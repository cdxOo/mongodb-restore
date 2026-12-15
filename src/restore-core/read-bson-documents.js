'use strict';
var BSON = require('bson');

var MIN_DOCUMENT_SIZE = 5; // int32 size + terminating null byte
// largest document the server can hold internally (16 MiB + 16 KiB)
var MAX_DOCUMENT_SIZE = 16 * 1024 * 1024 + 16 * 1024;

// yields the documents of a stream of concatenated bson documents
// (the mongodump format); "chunks" is any (async) iterable of buffers,
// e.g. fs.createReadStream() or [ someBuffer ]
async function * readBsonDocuments (chunks, bag = {}) {
    var { source = 'bson input' } = bag;

    var requiredBytes = 4; // bytes required before parsing can progress
    // offset of queue.chunks[0] within the whole input
    var inputBytePosition = 0;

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

        var buffer = queue.getJoinedBuffer();
        var parsed = yield* parseDocuments(buffer);

        var [ status, ...details ] = parsed;
        if (status === 'invalid-size') {
            var [ offset, size ] = details;
            throw new Error(
                `invalid bson document size ${size}` +
                ` at byte ${inputBytePosition + offset} of ${source}`
            );
        }
        else {
            var [ consumedBytes, nextRequiredBytes ] = details;
            requiredBytes = nextRequiredBytes;
            inputBytePosition += consumedBytes;
            queue.consumeBytes(consumedBytes);
        }
    }

    if (queue.bytesize > 0) {
        throw new Error(
            `truncated bson document at byte ${inputBytePosition} of ${source}`
        );
    }
}

// yields every complete document in "buffer"; when done returns
// [ status, offset, size ]:
//   [ 'invalid-size', offset, size ]: the document at "offset" has an
//       impossible size; documents before it were yielded
//   [ 'need-more-bytes', consumedBytes, requiredBytes ]: the document
//       at "consumedBytes" is incomplete and "requiredBytes" long
//   [ 'need-next-size-field', consumedBytes, 4 ]: every complete document was
//       yielded; less than 4 bytes (the next size field) are left
function * parseDocuments (buffer) {
    var offset = 0;
    while (buffer.length - offset >= 4) {
        var size = buffer.readInt32LE(offset);
        if (size < MIN_DOCUMENT_SIZE || size > MAX_DOCUMENT_SIZE) {
            return [ 'invalid-size', offset, size ];
        }
        if (buffer.length - offset < size) {
            return [ 'need-more-bytes', offset, size ];
        }

        // NOTE: this is a generator, delegated to with "yield*" from the
        // async generator readBsonDocuments(), so "yield" hands the
        // document to the consumer (the for-await loop in
        // internal-restore-documents.js) and pauses here until the
        // consumer asks for the next one; nothing more is read while
        // it is busy (e.g. inserting a batch)
        yield BSON.deserialize(buffer.subarray(offset, offset + size));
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

module.exports = readBsonDocuments;
