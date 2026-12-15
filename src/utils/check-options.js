'use strict';

var ON_COLLECTION_EXISTS = [ 'throw', 'overwrite' ];

// validates the options of the public restore functions;
// "required" lists the options the function needs besides "from"
// and the connection, "fromType" is 'path', 'buffer' or 'stream'
var checkOptions = (options, bag = {}) => {
    var { required = [], fromType = 'path' } = bag;

    if (!options || typeof options !== 'object') {
        throw new Error('options must be an object');
    }

    var {
        con,
        uri,
        from,
        onCollectionExists,
        filterDocuments,
        transformDocuments,
    } = options;

    if (!con && !uri) {
        throw new Error('neither "con" nor "uri" option was given');
    }
    if (con && uri) {
        throw new Error('you cannot use both "uri" and "con" option');
    }

    for (var name of required) {
        if (!options[name]) {
            throw new Error(`missing "${name}" option`);
        }
    }

    if (!from) {
        throw new Error('missing "from" option');
    }
    if (fromType === 'buffer' && !Buffer.isBuffer(from)) {
        throw new Error('value of "from" option must be a buffer');
    }
    if (fromType === 'stream') {
        // buffers and strings are iterable too, but byte/char-wise
        if (typeof from === 'string' || ArrayBuffer.isView(from)) {
            throw new Error(
                'value of "from" option must be a stream or iterable'
                + ' of buffers; use restore.buffer() for a single buffer'
            );
        }
        if (!isIterable(from)) {
            throw new Error(
                'value of "from" option must be a stream or iterable'
                + ' of buffers'
            );
        }
    }

    if (
        onCollectionExists
        && !ON_COLLECTION_EXISTS.includes(onCollectionExists)
    ) {
        throw new Error(
            'when set "onCollectionExists" should be either'
            + ' "throw" or "overwrite"'
        );
    }

    for (var [ name, value ] of Object.entries({
        filterDocuments, transformDocuments
    })) {
        if (value && typeof value !== 'function') {
            throw new Error(`when set "${name}" must be a function`);
        }
    }
}

var isIterable = (value) => (
    typeof value[Symbol.asyncIterator] === 'function'
    || typeof value[Symbol.iterator] === 'function'
);

module.exports = checkOptions;
