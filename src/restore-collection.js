'use strict';
var fs = require('fs');
var { checkOptions } = require('./utils');
var { doRestoreStream } = require('./restore-core');

module.exports = (options) => {
    checkOptions(options, { required: [ 'database', 'collection' ] });
    // "metadata" is internal (restore.database() only) for now
    var { metadata, ...pass } = options;
    return doRestoreCollection(pass);
}

var doRestoreCollection = async (bag) => {
    var { from, ...pass } = bag;

    // fail before touching the database if the file is missing;
    // the file itself is streamed, not read into memory
    fs.accessSync(from, fs.constants.R_OK);

    await doRestoreStream({ ...pass, from: readFile(from), source: from });
};

// internal: used by restore.database() without checking the options
// again; also takes "metadata" (see restore-core/do-restore-stream.js)
module.exports.doRestoreCollection = doRestoreCollection;

// the file is only opened once iteration starts, so nothing is opened
// when the restore fails before reading (e.g. collection exists)
async function * readFile (path) {
    yield* fs.createReadStream(path);
}
