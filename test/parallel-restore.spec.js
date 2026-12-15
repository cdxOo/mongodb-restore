'use strict';
var { expect } = require('chai');
var fs = require('fs');
var os = require('os');
var fspath = require('path');
var { BSON } = require('mongodb');

var { initTestEnv } = require('../test-tools/test-helpers');
var restore = require('../src');

// multiple batches, so that it is still running when "broken" fails
var DOCUMENT_COUNT = 5000;

describe('parallel restore', () => {

    var server, uri, serverConnection, dir;
    beforeEach(async () => {
        ({ server, uri, serverConnection } = await initTestEnv());
        dir = fs.mkdtempSync(fspath.join(os.tmpdir(), 'mongodb-restore-'));
    });

    afterEach(async () => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (serverConnection) {
            serverConnection.close();
        }
        await server.stop();
    });

    var writeValid = (...path) => {
        var docs = [];
        for (var i = 0; i < DOCUMENT_COUNT; i += 1) {
            docs.push(BSON.serialize({ _id: i }));
        }
        writeFile(path, Buffer.concat(docs));
    };

    var writeBroken = (...path) => {
        writeFile(path, Buffer.from([ 1, 0, 0, 0 ])); // size too small
    };

    var writeFile = (path, buffer) => {
        var full = fspath.join(dir, ...path);
        fs.mkdirSync(fspath.dirname(full), { recursive: true });
        fs.writeFileSync(full, buffer);
    };

    var catchError = async (promise) => {
        try {
            await promise;
        }
        catch (e) {
            return e;
        }
    };

    var count = (database, collection) => (
        serverConnection.db(database).collection(collection)
        .countDocuments({})
    );

    for (let type of [ 'uri', 'con' ]) {
        let getServer = () => (
            type === 'uri' ? { uri } : { con: serverConnection }
        );

        it(`database() finishes other collections on error (${type})`, async () => {
            writeBroken('broken.bson');
            writeValid('valid.bson');

            var error = await catchError(restore.database({
                ...getServer(), database: 'db-1', from: dir,
            }));

            expect(error).to.be.instanceOf(Error);
            expect(error.message).to.match(/invalid bson document size/);
            expect(await count('db-1', 'valid')).to.eql(DOCUMENT_COUNT);
        });

        it(`dump() finishes other databases on error (${type})`, async () => {
            writeBroken('db-1', 'broken.bson');
            writeValid('db-2', 'valid.bson');

            var error = await catchError(restore.dump({
                ...getServer(), from: dir,
            }));

            expect(error).to.be.instanceOf(Error);
            expect(error.message).to.match(/invalid bson document size/);
            expect(await count('db-2', 'valid')).to.eql(DOCUMENT_COUNT);
        });
    }
});
