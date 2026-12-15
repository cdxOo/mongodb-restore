'use strict';
var { BSON } = require('mongodb');

var MIN_DOCUMENT_BYTES = 5; // int32 size + null byte
var MAX_DOCUMENT_BYTES = 16 * 1024 * 1024 + 16 * 1024; // 16MB + 16KB

// chunks = (async) iterable that contains buffers,
// e.g. fs.createReadStream() or [ someBuffer ]
async function * readBsonDocuments (chunks, bag = {}) {
    var { source = 'bson input', promoteValues = true } = bag;

    var requiredBytes = 4; // bytes required before parsing can progress
    var sourcePosition = 0; // offset of queue.chunks[0] within the source

    var queue = Queue();

    for await (var chunk of chunks) {
        verifyChunk(source, chunk);

        if (chunk.length === 0) {
            continue;
        }

        queue.addChunk(chunk);

        // a document spanning many chunks is concatenated once,
        // when it is complete, not on every chunk
        if (queue.bytesize < requiredBytes) {
            continue;
        }

        // bytes: 100101010101010010001010010
        // docs:  |doc.....|doc..|partial....
        var currentInputSlice = queue.getJoinedBuffer();

        // deserialized documents are consumed by the caller
        // delegating via 'yield*'
        var [ status, ...info ] = (
            yield* deserializeNextDocuments(currentInputSlice, { promoteValues })
        );

        if (status === 'invalid-doc-size') {
            throwInvalidDocumentSize({ source, sourcePosition, info });
        }

        var [ consumedBytes, nextRequiredBytes ] = info;
        requiredBytes = nextRequiredBytes;
        sourcePosition += consumedBytes;
        queue.consumeBytes(consumedBytes);
    }

    if (queue.bytesize > 0) {
        throwTruncatedDocument({ source, sourcePosition });
    }
}

function * deserializeNextDocuments (buffer, bsonOptions) {
    var offset = 0;
    while (buffer.length - offset >= 4) {
        var size = buffer.readInt32LE(offset);
        if (size < MIN_DOCUMENT_BYTES || size > MAX_DOCUMENT_BYTES) {
            return [ 'invalid-doc-size', offset, size ];
        }
        if (buffer.length - offset < size) {
            return [ 'need-more-bytes', offset, size ];
        }

        // wait here until consumer asks for next doc;
        // docs are consumed by internalRestoreDocuments (delegation)
        yield BSON.deserialize(
            buffer.subarray(offset, offset + size),
            bsonOptions
        );
        offset += size;
    }
    return [ 'need-next-size-field', offset, 4 ];
}

var Queue = () => {
    var queue = {
        chunks: [], // pending chunks we received but not yet parsed
        bytesize: 0, // total bytes of all pending chunks
    };

    queue.addChunk = (chunk) => {
        queue.chunks.push(chunk);
        queue.bytesize += chunk.length;
    }

    queue.maybeConcatChunks = () => {
        if (queue.chunks.length > 1) {
            queue.chunks = [ Buffer.concat(queue.chunks, queue.bytesize) ];
        }
    }

    // the concatenated buffer replaces the chunks, so calling this
    // again (e.g. from consumeBytes()) does not concatenate a second time
    queue.getJoinedBuffer = () => {
        queue.maybeConcatChunks();
        return queue.chunks[0] || Buffer.alloc(0);
    }

    // drops the first "bytesize" bytes, keeping the unparsed rest
    // as a single chunk
    queue.consumeBytes = (bytesize) => {
        var rest = queue.getJoinedBuffer().subarray(bytesize);
        queue.chunks = rest.length > 0 ? [ rest ] : [];
        queue.bytesize = rest.length;
    }

    return queue;
}

var verifyChunk = (source, chunk) => {
    // only node buffers for now; plain Uint8Arrays (e.g. from web
    // streams like a fetch() body) could be wrapped without copying
    // in the future
    if (!Buffer.isBuffer(chunk)) {
        throw new Error(
            `${source} yielded a chunk that is not a node Buffer`
            + ` (got ${describe(chunk)})`
        );
    }
}

var describe = (value) => (
    value === null ? 'null'
    : typeof value === 'object' ? (value.constructor || Object).name
    : typeof value
);

var throwInvalidDocumentSize = (errorBag) => {
    var { source, sourcePosition, info } = errorBag;
    var [ offset, size ] = info;
    throw new Error(
        `invalid bson document size ${size}` +
        ` at byte ${sourcePosition + offset} of ${source}`
    );
}

var throwTruncatedDocument = (errorBag) => {
    var { source, sourcePosition } = errorBag;
    throw new Error(
        `truncated bson document at byte ${sourcePosition} of ${source}`
    );
}

module.exports = readBsonDocuments;
