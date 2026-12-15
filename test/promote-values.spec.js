'use strict';
var { expect } = require('chai');
var fs = require('fs');
var os = require('os');
var fspath = require('path');
var { BSON } = require('mongodb');

var { initTestEnv } = require('../test-tools/test-helpers');
var restore = require('../src');

describe('promoteValues', () => {
    var database = 'db-1', collection = 'foo';
    var input = BSON.serialize({
        _id: 1,
        int: new BSON.Int32(5),
        double: new BSON.Double(5),
        long: BSON.Long.fromNumber(5),
        nested: { list: [ new BSON.Double(5), BSON.Long.fromNumber(5) ] },
    });

    var server, uri, serverConnection, dir;
    beforeEach(async () => {
        ({ server, uri, serverConnection } = await initTestEnv());
        dir = fs.mkdtempSync(fspath.join(os.tmpdir(), 'mongodb-restore-'));
        fs.mkdirSync(fspath.join(dir, database));
        fs.writeFileSync(
            fspath.join(dir, database, `${collection}.bson`), input
        );
    });

    afterEach(async () => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (serverConnection) {
            serverConnection.close();
        }
        await server.stop();
    });

    var variants = {
        dump: () => ({ from: dir }),
        database: () => ({ database, from: fspath.join(dir, database) }),
        collection: () => ({
            database, collection,
            from: fspath.join(dir, database, `${collection}.bson`),
        }),
        buffer: () => ({ database, collection, from: input }),
        stream: () => ({ database, collection, from: [ input ] }),
    };

    // types as stored on the server
    var storedTypes = async () => {
        var doc = await (
            serverConnection.db(database).collection(collection)
            .findOne({}, { promoteValues: false })
        );
        return [
            doc.int, doc.double, doc.long, ...doc.nested.list
        ].map(it => it._bsontype);
    };

    for (let [ name, getOptions ] of Object.entries(variants)) {
        it(`${name}() keeps number types when false`, async () => {
            var seen = undefined;
            await restore[name]({
                uri, ...getOptions(),
                promoteValues: false,
                filterDocuments: (doc) => {
                    seen = doc.long;
                    return true;
                },
            });

            expect(seen._bsontype).to.eql('Long');
            expect(await storedTypes()).to.eql([
                'Int32', 'Double', 'Long', 'Double', 'Long'
            ]);
        });

        it(`${name}() passes plain numbers by default`, async () => {
            var seen = undefined;
            await restore[name]({
                uri, ...getOptions(),
                filterDocuments: (doc) => {
                    seen = doc.long;
                    return true;
                },
            });

            expect(seen).to.equal(5);
            expect(await storedTypes()).to.eql([
                'Int32', 'Int32', 'Int32', 'Int32', 'Int32'
            ]);
        });
    }
});
