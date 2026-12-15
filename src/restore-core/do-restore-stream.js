'use strict';
var { maybeConnectServer, tryCreateCollection } = require('../utils');
var readBsonDocuments = require('./read-bson-documents');
var internalRestoreDocuments = require('./internal-restore-documents');

// shared by restore.stream(), restore.buffer() and restore.collection();
// "from" is any (async) iterable of node buffers; it is always closed
// when the restore ends, whether it succeeded, failed or stopped early
// (limit), and also when it fails before reading started
var doRestoreStream = async (bag) => {
    var {
        con,
        uri,
        database,
        collection,
        from,
        source = 'stream',

        limit,
        clean = true,
        onCollectionExists = 'throw',

        filterDocuments,
        transformDocuments,
    } = bag;

    // taken up front so that it can be closed in any case
    var iterator = getIterator(from);

    try {
        var isInternalConnection = !con;
        var serverConnection = await maybeConnectServer({ con, uri });

        try {
            var dbHandle = serverConnection.db(database);
            var dbCollection = dbHandle.collection(collection);

            await tryCreateCollection({
                dbHandle,
                collection,
                onCollectionExists
            });

            if (clean) {
                await dbCollection.deleteMany({});
            }

            await internalRestoreDocuments({
                collectionHandle: dbCollection,
                documents: readBsonDocuments(
                    // for-await needs an iterable; this one hands out the
                    // iterator taken above, so that the iterator read from
                    // is the same one closed in the finally below (passing
                    // "from" would create a second iterator)
                    { [Symbol.asyncIterator]: () => iterator },
                    { source }
                ),
                limit,
                filterDocuments,
                transformDocuments,
            });
        }
        finally {
            if (isInternalConnection) {
                serverConnection.close()
            }
        }
    }
    finally {
        await closeIterator(iterator);
        // a node stream's iterator only destroys the stream once
        // iteration has started, so destroy it explicitly as well
        closeSource(from);
    }
}

var getIterator = (from) => (
    typeof from[Symbol.asyncIterator] === 'function'
    ? from[Symbol.asyncIterator]()
    : from[Symbol.iterator]()
);

// return() destroys node streams and finishes generators; it is a no-op
// when iteration already ended; errors are swallowed so that they do not
// hide the error that ended the restore
var closeIterator = async (iterator) => {
    if (typeof iterator.return === 'function') {
        try {
            await iterator.return();
        }
        catch (e) {}
    }
}

// best effort, also used for sources that were rejected by option checks
// and therefore never reached doRestoreStream()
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
