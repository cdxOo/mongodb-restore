'use strict';
var expect = require('chai').expect,
    fs = require('fs'),
    fspath = require('path');

var { initTestEnv } = require('../test-tools/test-helpers');
var { internalRestoreDocuments } = require('../src/restore-core');
var restore = require('../src/index');

var fixture = (...parts) => fspath.join(
    __dirname, '..', 'fixtures', 'restore-collection', ...parts
);

describe('streaming restore', () => {
    var server, uri, dbName, serverConnection, dbHandle;

    beforeEach(async () => {
        ({
            server, uri, dbName, serverConnection, dbHandle
        } = await initTestEnv());
    });

    afterEach(async () => {
        if (serverConnection) {
            serverConnection.close();
        }
        await server.stop();
    });

    it('restores all documents of a file larger than one batch', async () => {
        await restore.collection({
            uri, database: dbName, collection: 'foo',
            from: fixture('large.bson'),
        });
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(9990);
    });

    it('inserts in batches and keeps document order', async () => {
        var sizes = [];
        var inserted = [];
        var collectionHandle = {
            insertMany: async (batch) => {
                sizes.push(batch.length);
                inserted.push(...batch);
            }
        };
        var documents = Array.from({ length: 25 }, (_, i) => ({ i }));

        var count = await internalRestoreDocuments({
            collectionHandle, documents, batchSize: 10
        });

        expect(count).to.equal(25);
        expect(sizes).to.eql([ 10, 10, 5 ]);
        expect(inserted.map(it => it.i))
            .to.eql(documents.map(it => it.i));
    });

    it('stops reading once "limit" is reached', async () => {
        var read = 0;
        async function* documents () {
            for (var i = 0; i < 100; i += 1) {
                read += 1;
                yield { i };
            }
        }
        var inserted = [];
        var count = await internalRestoreDocuments({
            collectionHandle: { insertMany: async (b) => {
                inserted.push(...b);
            } },
            documents: documents(),
            limit: 7,
            filterDocuments: (doc) => doc.i % 2 === 0,
        });

        expect(count).to.equal(7);
        expect(inserted.map(it => it.i)).to.eql([ 0, 2, 4, 6, 8, 10, 12 ]);
        expect(read).to.equal(13);
    });

    it('applies "limit" to a file restore', async () => {
        await restore.collection({
            uri, database: dbName, collection: 'foo',
            from: fixture('large.bson'),
            limit: 1500,
        });
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(1500);
    });

    it('restores from a buffer', async () => {
        await restore.buffer({
            uri, database: dbName, collection: 'foo',
            from: fs.readFileSync(fixture('large.bson')),
        });
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(9990);
    });

    it('fails on a missing file without creating the collection', async () => {
        var error;
        try {
            await restore.collection({
                uri, database: dbName, collection: 'foo',
                from: fixture('does-not-exist.bson'),
            });
        }
        catch (e) {
            error = e;
        }
        expect(error).to.exist;
        expect(error.code).to.equal('ENOENT');

        var names = (await dbHandle.listCollections().toArray())
            .map(it => it.name);
        expect(names).to.not.include('foo');
    });
});
