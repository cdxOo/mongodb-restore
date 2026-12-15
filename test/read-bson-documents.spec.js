'use strict';
var expect = require('chai').expect,
    fs = require('fs'),
    fspath = require('path'),
    { BSON } = require('mongodb');

var { readBsonDocuments } = require('../src/restore-core');
var { ejson } = require('../test-tools/test-helpers');

var collect = async (iterable) => {
    var out = [];
    for await (var it of iterable) {
        out.push(it);
    }
    return out;
};

var expectRejection = async (promise, pattern) => {
    var error;
    try {
        await promise;
    }
    catch (e) {
        error = e;
    }
    expect(error).to.exist;
    expect(error.message).to.match(pattern);
};

var docs = [
    { _id: 1, a: 'x' },
    { _id: 2, b: 'y'.repeat(300) },
    { _id: 3, nested: { c: [ 1, 2, 3 ] } },
];
var bytes = Buffer.concat(docs.map(it => BSON.serialize(it)));

describe('read-bson-documents', () => {
    it('reads documents from a single buffer', async () => {
        var out = await collect(readBsonDocuments([ bytes ]));
        expect(ejson(out)).to.eql(ejson(docs));
    });

    it('handles every possible split into two chunks', async () => {
        for (var i = 0; i <= bytes.length; i += 1) {
            var out = await collect(readBsonDocuments([
                bytes.subarray(0, i),
                bytes.subarray(i),
            ]));
            expect(ejson(out), `split at ${i}`).to.eql(ejson(docs));
        }
    });

    it('handles one byte per chunk', async () => {
        var chunks = [ ...bytes ].map(b => Buffer.from([ b ]));
        var out = await collect(readBsonDocuments(chunks));
        expect(ejson(out)).to.eql(ejson(docs));
    });

    it('yields nothing for empty input', async () => {
        expect(await collect(readBsonDocuments([]))).to.eql([]);
        expect(await collect(readBsonDocuments([ Buffer.alloc(0) ])))
            .to.eql([]);
    });

    it('reads a fixture file stream like the whole file', async () => {
        var path = fspath.join(
            __dirname, '..', 'fixtures', 'restore-collection', 'large.bson'
        );
        var streamed = await collect(readBsonDocuments(
            fs.createReadStream(path, { highWaterMark: 1000 })
        ));
        var whole = await collect(readBsonDocuments([
            fs.readFileSync(path)
        ]));
        expect(streamed).to.have.length(9990);
        expect(ejson(streamed)).to.eql(ejson(whole));
    });

    it('throws on a truncated document', async () => {
        await expectRejection(
            collect(readBsonDocuments(
                [ bytes.subarray(0, bytes.length - 3) ],
                { source: 'foo.bson' }
            )),
            /truncated bson document at byte \d+ of foo\.bson/
        );
    });

    it('throws on trailing bytes shorter than a size field', async () => {
        await expectRejection(
            collect(readBsonDocuments([ bytes, Buffer.from([ 1, 2 ]) ])),
            /truncated bson document at byte/
        );
    });

    it('throws instead of looping on a zero size', async () => {
        await expectRejection(
            collect(readBsonDocuments([ Buffer.alloc(16) ])),
            /invalid bson document size 0 at byte 0/
        );
    });

    it('reports the position of a bad size in the whole input', async () => {
        var bad = Buffer.alloc(8); // size 0
        await expectRejection(
            collect(readBsonDocuments([
                bytes.subarray(0, 10),
                bytes.subarray(10),
                bad,
            ])),
            new RegExp(`invalid bson document size 0 at byte ${bytes.length} `)
        );
    });

    it('reports the position of a truncated document', async () => {
        await expectRejection(
            collect(readBsonDocuments([
                bytes,
                bytes.subarray(0, 7),
            ])),
            new RegExp(`truncated bson document at byte ${bytes.length} `)
        );
    });

    it('throws on a negative or oversized size', async () => {
        var negative = Buffer.alloc(8);
        negative.writeInt32LE(-1, 0);
        await expectRejection(
            collect(readBsonDocuments([ negative ])),
            /invalid bson document size -1/
        );

        var huge = Buffer.alloc(8);
        huge.writeInt32LE(0x7fffffff, 0);
        await expectRejection(
            collect(readBsonDocuments([ huge ])),
            /invalid bson document size 2147483647/
        );
    });
});
