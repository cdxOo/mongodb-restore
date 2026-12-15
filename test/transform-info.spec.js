'use strict';
var { expect } = require('chai');
var fs = require('fs');
var fspath = require('path');

var { initTestEnv } = require('../test-tools/test-helpers');
var restore = require('../src');

describe('transformDocuments info', () => {
    var database = 'db-2', collection = 'alice';
    var dump = fspath.join(
        __dirname, '..', 'fixtures', 'restore-dump', 'dump-1'
    );
    var file = fspath.join(dump, database, `${collection}.bson`);

    var server, uri, serverConnection;
    beforeEach(async () => {
        ({ server, uri, serverConnection } = await initTestEnv());
    });

    afterEach(async () => {
        if (serverConnection) {
            serverConnection.close();
        }
        await server.stop();
    });

    var variants = {
        dump: () => ({ from: dump }),
        database: () => ({ database, from: fspath.join(dump, database) }),
        collection: () => ({ database, collection, from: file }),
        buffer: () => ({
            database, collection, from: fs.readFileSync(file)
        }),
        stream: () => ({
            database, collection, from: fs.createReadStream(file)
        }),
    };

    for (let [ name, getOptions ] of Object.entries(variants)) {
        it(`${name}() passes collection and database`, async () => {
            await restore[name]({
                uri, ...getOptions(),
                transformDocuments: (doc, info) => ({ ...doc, info }),
            });

            var doc = await (
                serverConnection.db(database).collection(collection)
                .findOne({})
            );
            expect(doc.info).to.eql({ collection, database });
        });
    }
});
