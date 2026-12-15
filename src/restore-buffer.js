'use strict';
var { checkOptions } = require('./utils');
var { doRestoreStream } = require('./restore-core');

module.exports = (options) => {
    checkOptions(options, {
        required: [ 'database', 'collection' ],
        fromType: 'buffer',
    });
    // "metadata" is internal (restore.database() only) for now
    var { metadata, ...pass } = options;
    return doRestoreBuffer(pass);
}

var doRestoreBuffer = async (bag) => {
    var { from, ...pass } = bag;
    await doRestoreStream({ ...pass, from: [ from ], source: 'buffer' });
}
