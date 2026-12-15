'use strict';
var expect = require('chai').expect,
    fs = require('fs'),
    fspath = require('path'),
    { Readable } = require('stream');

var { initTestEnv } = require('../test-tools/test-helpers');
var restore = require('../src/index');
var errors = require('../src/errors');

var fixture = (...parts) => fspath.join(
    __dirname, '..', 'fixtures', 'restore-collection', ...parts
);

var rejectionOf = async (promise) => {
    try {
        await promise;
    }
    catch (e) {
        return e;
    }
    throw new Error('expected a rejection');
};

describe('restore-stream', () => {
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

    var count = () => dbHandle.collection('foo').countDocuments();
    var target = () => ({ uri, database: dbName, collection: 'foo' });

    describe('sources', () => {
        it('restores from a node readable stream', async () => {
            var stream = fs.createReadStream(
                fixture('large.bson'), { highWaterMark: 1000 }
            );
            await restore.stream({ ...target(), from: stream });
            expect(await count()).to.equal(9990);
            expect(stream.destroyed).to.equal(true);
        });

        it('restores from an async generator of buffers', async () => {
            var bytes = fs.readFileSync(fixture('large.bson'));
            async function* chunks () {
                for (var i = 0; i < bytes.length; i += 777) {
                    yield bytes.subarray(i, i + 777);
                }
            }
            await restore.stream({ ...target(), from: chunks() });
            expect(await count()).to.equal(9990);
        });

        it('restores from an array of buffers', async () => {
            var bytes = fs.readFileSync(fixture('foo.bson'));
            await restore.stream({
                ...target(),
                from: [ bytes.subarray(0, 10), bytes.subarray(10) ],
            });
            expect(await count()).to.equal(2);
        });
    });

    describe('chunks', () => {
        it('rejects chunks that are not node buffers', async () => {
            var stream = fs.createReadStream(fixture('foo.bson'));
            stream.setEncoding('latin1');

            var error = await rejectionOf(
                restore.stream({ ...target(), from: stream })
            );
            expect(error.message).to.match(
                /stream yielded a chunk that is not a node Buffer \(got string\)/
            );
            expect(stream.destroyed).to.equal(true);
        });
    });

    describe('closing', () => {
        it('closes the stream when "limit" stops reading early', async () => {
            var stream = fs.createReadStream(
                fixture('large.bson'), { highWaterMark: 1000 }
            );
            await restore.stream({ ...target(), from: stream, limit: 10 });
            expect(await count()).to.equal(10);
            expect(stream.destroyed).to.equal(true);
        });

        it('closes the stream when the restore fails before reading', async () => {
            await dbHandle.collection('foo').insertOne({ exists: true });
            var stream = fs.createReadStream(fixture('foo.bson'));

            var error = await rejectionOf(
                restore.stream({ ...target(), from: stream })
            );
            expect(error).to.be.instanceOf(errors.CollectionsExist);
            expect(stream.destroyed).to.equal(true);
        });

        it('closes the stream when the options are invalid', () => {
            var stream = fs.createReadStream(fixture('foo.bson'));
            expect(() => restore.stream({
                uri, collection: 'foo', from: stream
            })).to.throw(/missing "database" option/);
            expect(stream.destroyed).to.equal(true);
        });

        it('passes on an error of the source stream', async () => {
            var bytes = fs.readFileSync(fixture('large.bson'));
            var stream = new Readable({
                read () {
                    if (!this.sent) {
                        this.sent = true;
                        this.push(bytes.subarray(0, 50000));
                    }
                    else {
                        this.destroy(new Error('connection reset'));
                    }
                }
            });

            var error = await rejectionOf(restore.stream({
                ...target(), from: stream
            }));
            expect(error.message).to.equal('connection reset');
            // documents read before the error stay restored
            expect(await count()).to.be.within(1, 9989);
        });
    });
});
