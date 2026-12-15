'use strict';
var fs = require('fs');
var fspath = require('path');
var { BSON } = require('mongodb');

var readMetadata = (bag) => {
    var { from, collection } = bag;

    var path = fspath.join(from, `${collection}.metadata.json`);
    if (!fs.existsSync(path)) {
        return undefined;
    }

    try {
        // canonical mode keeps number types, e.g. Int32 vs Double
        var text = fs.readFileSync(path, 'utf8');
        return BSON.EJSON.parse(text, { relaxed: false });
    }
    catch (e) {
        throw new Error(`cannot read metadata file ${path}: ${e.message}`);
    }
}

module.exports = readMetadata;
