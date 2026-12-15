'use strict';
var fs = require('fs');
var fspath = require('path');
var restoreCollection = require('./restore-collection');

var {
    checkOptions,
    maybeConnectServer,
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
    } = bag;
    
    var bsonRX = /\.bson$/;

    var isInternalConnection = !con;
    var serverConnection = await maybeConnectServer({ con, uri });
    var dbHandle = serverConnection.db(database);

    var collections = (
        fs.readdirSync(from)
        .filter(filename => bsonRX.test(filename))
        .map(filename => ({
            filename,
            mongoname: filename.replace(bsonRX, ''),
        }))
    );

    try {
        await verifyCollectionsDontExist({
            dbHandle,
            collections: collections.map(it => it.mongoname),
            onCollectionExists,
        });

        await Promise.all(
            collections.map(({ filename, mongoname }) => {
                var wrappedTransform = undefined;
                if (transformDocuments) {
                    wrappedTransform = (doc, info = {}) => (
                        transformDocuments(doc, {
                            ...info,
                            collection: mongoname
                        })
                    );
                }
                return restoreCollection({
                    con: serverConnection,
                    database,
                    collection: mongoname,
                    from: fspath.join(from, filename),

                    clean,
                    onCollectionExists,
                    filterDocuments,
                    transformDocuments: wrappedTransform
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
