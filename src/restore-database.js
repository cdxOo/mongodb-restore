'use strict';
var fs = require('fs');
var fspath = require('path');
var { doRestoreCollection } = require('./restore-collection');

var {
    checkOptions,
    emitWarning,
    maybeConnectServer,
    readMetadata,
    verifyCollectionsDontExist,
} = require('./utils');

module.exports = (options) => {
    checkOptions(options, { required: [ 'database' ] });
    return doRestoreDatabase(options);
}

var doRestoreDatabase = async (bag) => {
    var {
        con, uri, database, from,
        clean = true,
        onCollectionExists = 'throw',
        filterDocuments,
        transformDocuments,
        restoreMetadata = false,
    } = bag;
    
    var bsonRX = /\.bson$/;

    // read before connecting, so that a bad path or a broken metadata
    // file fails before anything is written
    var collections = (
        fs.readdirSync(from)
        .filter(filename => bsonRX.test(filename))
        .map(filename => ({
            filename,
            mongoname: filename.replace(bsonRX, ''),
        }))
    );
    if (restoreMetadata) {
        collections = withMetadata({ database, from, collections });
    }

    var isInternalConnection = !con;
    var serverConnection = await maybeConnectServer({ con, uri });
    var dbHandle = serverConnection.db(database);

    try {
        await verifyCollectionsDontExist({
            dbHandle,
            collections: collections.map(it => it.mongoname),
            onCollectionExists,
        });

        await Promise.all(
            collections.map(({ filename, mongoname, metadata }) => {
                var wrappedTransform = undefined;
                if (transformDocuments) {
                    wrappedTransform = (doc, info = {}) => (
                        transformDocuments(doc, {
                            ...info,
                            collection: mongoname
                        })
                    );
                }
                return doRestoreCollection({
                    con: serverConnection,
                    database,
                    collection: mongoname,
                    from: fspath.join(from, filename),

                    clean,
                    onCollectionExists,
                    filterDocuments,
                    transformDocuments: wrappedTransform,
                    metadata,
                })
            })
        );
    }
    finally {
        if (isInternalConnection) {
            serverConnection.close()
        }
    }
}

// attaches the dumped metadata to each collection; views are skipped
// (their bson file, as written by @cdxoo/mongodb-dump, holds the
// documents as read through the view, not data of their own) and
// other types than plain collections (e.g. time-series) are restored
// without their metadata
var withMetadata = (bag) => {
    var { database, from, collections } = bag;

    var out = [];
    for (var it of collections) {
        var metadata = readMetadata({ from, collection: it.mongoname });
        var { type = 'collection' } = metadata || {};

        if (type === 'view') {
            emitWarning(
                `${database}.${it.mongoname} is a view; views are not`
                + ' restored, its bson file was skipped',
                'METADATA_VIEW_SKIPPED'
            );
            continue;
        }
        if (type !== 'collection') {
            emitWarning(
                `${database}.${it.mongoname} has the unsupported type`
                + ` "${type}"; its documents are restored into a plain`
                + ' collection without its metadata',
                'METADATA_UNSUPPORTED_TYPE'
            );
            metadata = undefined;
        }
        out.push({ ...it, metadata });
    }
    return out;
}
