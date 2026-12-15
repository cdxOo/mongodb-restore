'use strict';

var BATCH_SIZE = 1000;

// inserts documents from an (async) iterable in batches so that
// at most one batch is held in memory at a time;
// "limit" counts documents after filtering, and reading stops
// as soon as it is reached
var internalRestoreDocuments = async (bag) => {
    var {
        collectionHandle,
        documents,

        limit,
        filterDocuments,
        transformDocuments,
        batchSize = BATCH_SIZE,
    } = bag;

    var batch = [];
    var count = 0;

    var flush = async () => {
        if (batch.length > 0) {
            await collectionHandle.insertMany(batch);
            batch = [];
        }
    };

    if (limit && limit <= 0) {
        return 0;
    }

    for await (var doc of documents) {
        if (filterDocuments && !filterDocuments(doc)) {
            continue;
        }
        batch.push(transformDocuments ? transformDocuments(doc) : doc);
        count += 1;

        if (batch.length >= batchSize) {
            await flush();
        }
        if (limit && count >= limit) {
            break; // also closes the underlying file stream
        }
    }
    await flush();

    return count;
}

module.exports = internalRestoreDocuments;
