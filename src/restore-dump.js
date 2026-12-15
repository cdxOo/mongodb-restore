'use strict';
var fs = require('fs');
var fspath = require('path');
var restoreDatabase = require('./restore-database');

var {
    checkOptions,
    maybeConnectServer,
    waitForAll,
} = require('./utils');

module.exports = (options) => {
    checkOptions(options);
    return doRestoreDump(options);
}

var doRestoreDump = async (bag) => {
    var {
        con,
        uri,
        from,

        clean = true,
        onCollectionExists = 'throw',
        filterDocuments,
        transformDocuments,
        restoreMetadata = false,
        promoteValues = true,
    } = bag;

    // read before connecting, so that a bad path fails before
    // a connection is opened
    var databases = (
        fs.readdirSync(from)
        .map(filename => ({
            name: filename,
            path: fspath.join(from, filename)
        }))
        .filter(it => fs.statSync(it.path).isDirectory())
    );

    var isInternalConnection = !con;
    var serverConnection = await maybeConnectServer({ con, uri });

    try {
        await waitForAll(
            databases.map(({ name, path }) => {
                var wrappedTransform = undefined;
                if (transformDocuments) {
                    wrappedTransform = (doc, info = {}) => (
                        transformDocuments(doc, { ...info, database: name })
                    );
                }
                return restoreDatabase({
                    con: serverConnection,
                    database: name,
                    from: path,

                    clean,
                    onCollectionExists,
                    filterDocuments,
                    transformDocuments: wrappedTransform,
                    promoteValues,
                    restoreMetadata,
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
