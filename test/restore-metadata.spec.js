'use strict';
var expect = require('chai').expect,
    fs = require('fs'),
    os = require('os'),
    fspath = require('path');

var { initTestEnv } = require('../test-tools/test-helpers');
var restore = require('../src/index');

var fixture = (...parts) => fspath.join(
    __dirname, '..', 'fixtures', 'restore-metadata', ...parts
);

// collects our process warnings; they are emitted on the next tick
var captureWarnings = () => {
    var warnings = [];
    var listener = (warning) => {
        if (warning.name === 'MongodbRestoreWarning') {
            warnings.push(warning);
        }
    };
    process.on('warning', listener);
    return {
        warnings,
        stop: async () => {
            await new Promise(resolve => setImmediate(resolve));
            process.off('warning', listener);
        },
    };
};

// a database dump dir in a temp dir, with foo.bson from the fixtures
// and the given metadata (an object or raw text) as foo.metadata.json
var tmpDirs = [];
var tmpDatabaseDir = (metadata) => {
    var dir = fs.mkdtempSync(fspath.join(os.tmpdir(), 'restore-metadata-'));
    tmpDirs.push(dir);
    fs.copyFileSync(
        fixture('dump-1', 'db-1', 'foo.bson'),
        fspath.join(dir, 'foo.bson')
    );
    fs.writeFileSync(
        fspath.join(dir, 'foo.metadata.json'),
        typeof metadata === 'string' ? metadata : JSON.stringify(metadata)
    );
    return dir;
};

describe('restore-metadata', () => {
    var server, uri, dbName, serverConnection, dbHandle, capture;

    beforeEach(async () => {
        ({
            server, uri, dbName, serverConnection, dbHandle
        } = await initTestEnv({ instance: { dbName: 'db-1' }}));
        capture = captureWarnings();
    });

    afterEach(async () => {
        await capture.stop();
        for (var dir of tmpDirs.splice(0)) {
            fs.rmSync(dir, { recursive: true, force: true });
        }
        if (serverConnection) {
            serverConnection.close();
        }
        await server.stop();
    });

    var indexNames = async (collection) => (
        (await dbHandle.collection(collection).indexes())
        .map(it => it.name)
        .sort()
    );
    var collectionInfo = async (name) => (
        (await dbHandle.listCollections({ name }).toArray())[0]
    );
    var codes = () => capture.warnings.map(it => it.code);

    it('ignores metadata unless "restoreMetadata" is set', async () => {
        await restore.database({
            uri, database: dbName, from: fixture('dump-1', 'db-1'),
        });

        expect(await indexNames('foo')).to.eql([ '_id_' ]);
        expect((await collectionInfo('bar')).options).to.eql({});
    });

    it('restores indexes and collection options', async () => {
        await restore.database({
            uri, database: dbName, from: fixture('dump-1', 'db-1'),
            restoreMetadata: true,
        });

        expect(await indexNames('foo')).to.eql([
            '_id_', 'myprop_unique', 'n_-1_myprop_1'
        ]);
        var unique = (await dbHandle.collection('foo').indexes())
            .find(it => it.name === 'myprop_unique');
        expect(unique.unique).to.equal(true);
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(2);

        var { options } = await collectionInfo('bar');
        expect(options.capped).to.equal(true);
        expect(options.size).to.equal(4096);
        expect(options.validator).to.eql({ myprop: { $type: 'string' } });
        expect(await dbHandle.collection('bar').countDocuments())
            .to.equal(2);

        // fooview has only metadata, no bson file
        expect(await collectionInfo('fooview')).to.equal(undefined);
        await capture.stop();
        expect(codes()).to.eql([]);
    });

    it('passes "restoreMetadata" down from dump()', async () => {
        await restore.dump({
            uri, from: fixture('dump-1'), restoreMetadata: true,
        });
        expect(await indexNames('foo')).to.include('myprop_unique');
    });

    it('skips views that come with a bson file', async () => {
        await restore.database({
            uri, database: dbName,
            from: fixture('dump-with-view-data', 'db-1'),
            restoreMetadata: true,
        });

        expect(await collectionInfo('fooview')).to.equal(undefined);
        expect(await indexNames('foo')).to.include('myprop_unique');
        await capture.stop();
        expect(codes()).to.eql([ 'METADATA_VIEW_SKIPPED' ]);
        expect(capture.warnings[0].message).to.match(/db-1\.fooview/);
    });

    it('leaves existing collections alone and warns', async () => {
        await dbHandle.createCollection('foo');

        await restore.database({
            uri, database: dbName, from: fixture('dump-1', 'db-1'),
            restoreMetadata: true,
            onCollectionExists: 'overwrite',
        });

        expect(await indexNames('foo')).to.eql([ '_id_' ]);
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(2);
        // bar did not exist, so it gets its metadata
        expect((await collectionInfo('bar')).options.capped)
            .to.equal(true);

        await capture.stop();
        expect(codes()).to.eql([ 'METADATA_COLLECTION_EXISTS' ]);
        expect(capture.warnings[0].message).to.match(/db-1\.foo /);
    });

    it('fails on a broken metadata file before writing', async () => {
        var dir = tmpDatabaseDir('{ not json');
        var error;
        try {
            await restore.database({
                uri, database: dbName, from: dir, restoreMetadata: true,
            });
        }
        catch (e) {
            error = e;
        }
        expect(error).to.exist;
        expect(error.message).to.match(/cannot read metadata file .*foo/);
        expect(await collectionInfo('foo')).to.equal(undefined);
    });

    it('restores unsupported types without metadata', async () => {
        var dir = tmpDatabaseDir({
            collectionName: 'foo',
            type: 'timeseries',
            options: { timeseries: { timeField: 'ts' } },
            indexes: [],
        });
        await restore.database({
            uri, database: dbName, from: dir, restoreMetadata: true,
        });

        expect((await collectionInfo('foo')).options).to.eql({});
        expect(await dbHandle.collection('foo').countDocuments())
            .to.equal(2);
        await capture.stop();
        expect(codes()).to.eql([ 'METADATA_UNSUPPORTED_TYPE' ]);
    });

    it('ignores "metadata" passed to the public functions', async () => {
        var metadata = {
            options: { capped: true, size: 4096 },
            indexes: [ { v: 2, key: { myprop: 1 }, name: 'myprop_1' } ],
        };
        var from = fixture('dump-1', 'db-1', 'foo.bson');

        await restore.collection({
            uri, database: dbName, collection: 'c1', from, metadata,
        });
        await restore.buffer({
            uri, database: dbName, collection: 'c2',
            from: fs.readFileSync(from), metadata,
        });
        await restore.stream({
            uri, database: dbName, collection: 'c3',
            from: fs.createReadStream(from), metadata,
        });

        for (var name of [ 'c1', 'c2', 'c3' ]) {
            expect((await collectionInfo(name)).options, name).to.eql({});
            expect(await indexNames(name), name).to.eql([ '_id_' ]);
            expect(await dbHandle.collection(name).countDocuments(), name)
                .to.equal(2);
        }
    });

    it('handles the format of older mongodump versions', async () => {
        // no collectionName/type, "ns" in the index specs
        var dir = tmpDatabaseDir({
            options: {},
            indexes: [
                {
                    v: { $numberInt: '2' },
                    key: { _id: { $numberInt: '1' } },
                    name: '_id_',
                    ns: 'db-1.foo',
                },
                {
                    v: { $numberInt: '2' },
                    key: { myprop: { $numberInt: '1' } },
                    name: 'myprop_1',
                    ns: 'db-1.foo',
                },
            ],
        });
        await restore.database({
            uri, database: dbName, from: dir, restoreMetadata: true,
        });

        expect(await indexNames('foo')).to.eql([ '_id_', 'myprop_1' ]);
    });
});
