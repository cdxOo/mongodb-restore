'use strict';
var { maybeConnectServer, tryCreateCollection, emitWarning }
    = require('../utils');

var readBsonDocuments = require('./read-bson-documents');
var internalRestoreDocuments = require('./internal-restore-documents');
var restoreIndexes = require('./restore-indexes');

var doRestoreStream = async (bag) => {
    var {
        con,
        uri,
        database,
        collection,
        from, // any (async) iterable of node buffers; auto-closes
        source = 'stream',

        limit,
        clean = true,
        onCollectionExists = 'throw',

        filterDocuments,
        transformDocuments,
        // set to false to keep the number types, e.g. Long or Double
        promoteValues = true,

        metadata, // internal use; from .metadata.json
    } = bag;

    // taken up front so that it can be closed in any case
    var iterator = getIterator(from);

    try {
        var isInternalConnection = !con;
        var serverConnection = await maybeConnectServer({ con, uri });

        try {
            var dbHandle = serverConnection.db(database);
            var dbCollection = dbHandle.collection(collection);

            var isCreated = await tryCreateCollection({
                dbHandle,
                collection,
                onCollectionExists,
                options: metadata && metadata.options,
            });

            if (metadata && !isCreated) {
                emitWarning(
                    `collection ${database}.${collection} already exists;`
                    + ' its options and indexes from the dumped metadata'
                    + ' were not restored',
                    'METADATA_COLLECTION_EXISTS'
                );
            }

            // newly created capped collections fail when we delete here
            if (clean && !isCreated) {
                await dbCollection.deleteMany({});
            }

            await internalRestoreDocuments({
                collectionHandle: dbCollection,
                documents: readBsonDocuments(
                    // wrapper to keep the iterator the same so we can use
                    // for-await down stream which has some benefits
                    // over manual 'await iterator.next()'
                    { [Symbol.asyncIterator]: () => iterator },
                    { source, promoteValues }
                ),
                limit,
                filterDocuments,
                transformDocuments: transformDocuments && (
                    (doc) => transformDocuments(doc, { collection, database })
                ),
            });

            if (metadata && isCreated) {
                await restoreIndexes({
                    dbHandle,
                    collection,
                    indexes: metadata.indexes,
                });
            }
        }
        finally {
            if (isInternalConnection) {
                serverConnection.close()
            }
        }
    }
    finally {
        await closeIterator(iterator);
        // explicitely destory stream in case iteration didnt start yet
        // which node stream iterator doesnt cover
        closeSource(from);
    }
}

var getIterator = (from) => (
    typeof from[Symbol.asyncIterator] === 'function'
    ? from[Symbol.asyncIterator]()
    : from[Symbol.iterator]()
);

// return() destroys node streams and finishes generators
// its noop when iteration already ended
// errors are swallowed to avoid hiding the actual error that broke restore
var closeIterator = async (iterator) => {
    if (typeof iterator.return === 'function') {
        try {
            await iterator.return();
        }
        catch (e) {}
    }
}

// NOTE: best effort, works for now maybe review later
var closeSource = (from) => {
    if (!from) {
        return;
    }
    if (typeof from.destroy === 'function') {
        if (!from.destroyed) {
            from.destroy();
        }
    }
    else if (typeof from.return === 'function') {
        Promise.resolve(from.return()).catch(() => {});
    }
}

doRestoreStream.closeSource = closeSource;
module.exports = doRestoreStream;
