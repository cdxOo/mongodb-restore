'use strict';
// creates fixtures/restore-metadata/ with a real mongodump (needs the
// mongodump binary on the PATH); run:
//   node test-tools/create-metadata-fixtures.js
var fs = require('fs');
var fspath = require('path');
var { execFileSync } = require('child_process');
var { MongoMemoryServer } = require('mongodb-memory-server');
var { MongoClient } = require('mongodb');

var target = fspath.join(__dirname, '..', 'fixtures', 'restore-metadata');

var run = async () => {
    var server = new MongoMemoryServer();
    await server.start();
    // the instance uri contains a database name, which mongodump
    // refuses to combine with --db
    var uri = server.getInstanceInfo().uri.replace(/\/[^/]*$/, '/');
    var con = await MongoClient.connect(uri);

    try {
        var db = con.db('db-1');

        // plain collection with a unique and a compound index
        await db.collection('foo').insertMany([
            { myprop: 'one', n: 1 },
            { myprop: 'two', n: 2 },
        ]);
        await db.collection('foo').createIndex(
            { myprop: 1 }, { unique: true, name: 'myprop_unique' }
        );
        await db.collection('foo').createIndex({ n: -1, myprop: 1 });

        // collection options: capped + validator
        await db.createCollection('bar', {
            capped: true,
            size: 4096,
            validator: { myprop: { $type: 'string' } },
        });
        await db.collection('bar').insertMany([
            { myprop: 'three' },
            { myprop: 'four' },
        ]);

        // view, dumped by mongodump as metadata only
        await db.createCollection('fooview', {
            viewOn: 'foo',
            pipeline: [ { $match: { n: 1 } } ],
        });

        fs.rmSync(target, { recursive: true, force: true });
        execFileSync('mongodump', [
            '--uri', uri, '--db', 'db-1',
            '--out', fspath.join(target, 'dump-1'),
            '--quiet',
        ]);

        // mongodb-dump also writes a bson file for views (the documents
        // as read through the view); emulate that in a second dump
        var withViewData = fspath.join(target, 'dump-with-view-data');
        fs.cpSync(fspath.join(target, 'dump-1'), withViewData, {
            recursive: true
        });
        fs.copyFileSync(
            fspath.join(withViewData, 'db-1', 'foo.bson'),
            fspath.join(withViewData, 'db-1', 'fooview.bson')
        );
    }
    finally {
        await con.close();
        await server.stop();
    }
}

run().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
