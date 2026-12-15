'use strict';
var expect = require('chai').expect;

var restore = require('../src/index');

var base = {
    dump: { uri: 'mongodb://x', from: 'dir' },
    database: { uri: 'mongodb://x', database: 'db', from: 'dir' },
    collection: {
        uri: 'mongodb://x', database: 'db', collection: 'c', from: 'f.bson'
    },
    buffer: {
        uri: 'mongodb://x', database: 'db', collection: 'c',
        from: Buffer.alloc(0)
    },
    stream: {
        uri: 'mongodb://x', database: 'db', collection: 'c',
        from: []
    },
};

// all checks run synchronously before any io, so a bad option
// throws from the call itself instead of rejecting the promise
var expectThrow = (fn, options, pattern) => {
    expect(() => fn(options)).to.throw(pattern);
};

describe('check-options', () => {
    for (var [ name, valid ] of Object.entries(base)) {
        describe(`restore.${name}()`, () => {
            var fn = restore[name];
            var options = valid;

            it('requires an options object', () => {
                expectThrow(fn, undefined, /options must be an object/);
            });

            it('requires exactly one of "con" and "uri"', () => {
                var { uri, ...noConnection } = options;
                expectThrow(fn, noConnection, /neither "con" nor "uri"/);
                expectThrow(
                    fn, { ...options, con: {} },
                    /cannot use both "uri" and "con"/
                );
            });

            it('requires "from"', () => {
                expectThrow(
                    fn, { ...options, from: undefined },
                    /missing "from" option/
                );
            });

            it('rejects an unknown "onCollectionExists"', () => {
                expectThrow(
                    fn, { ...options, onCollectionExists: 'merge' },
                    /"onCollectionExists" should be either/
                );
            });

            it('rejects non-function document callbacks', () => {
                expectThrow(
                    fn, { ...options, transformDocuments: 'nope' },
                    /"transformDocuments" must be a function/
                );
                expectThrow(
                    fn, { ...options, filterDocuments: {} },
                    /"filterDocuments" must be a function/
                );
            });
        });
    }

    it('requires "database" where needed', () => {
        for (var name of [ 'database', 'collection', 'buffer', 'stream' ]) {
            expectThrow(
                restore[name], { ...base[name], database: undefined },
                /missing "database" option/
            );
        }
    });

    it('requires "collection" where needed', () => {
        for (var name of [ 'collection', 'buffer', 'stream' ]) {
            expectThrow(
                restore[name], { ...base[name], collection: undefined },
                /missing "collection" option/
            );
        }
    });

    it('requires a buffer for restore.buffer()', () => {
        expectThrow(
            restore.buffer, { ...base.buffer, from: 'f.bson' },
            /"from" option must be a buffer/
        );
    });

    it('requires an iterable for restore.stream()', () => {
        expectThrow(
            restore.stream, { ...base.stream, from: {} },
            /must be a stream or iterable of buffers$/
        );
        expectThrow(
            restore.stream, { ...base.stream, from: 42 },
            /must be a stream or iterable of buffers$/
        );
    });

    it('rejects a single buffer or string for restore.stream()', () => {
        for (var from of [ Buffer.from('x'), 'f.bson' ]) {
            expectThrow(
                restore.stream, { ...base.stream, from },
                /use restore\.buffer\(\) for a single buffer/
            );
        }
    });
});
