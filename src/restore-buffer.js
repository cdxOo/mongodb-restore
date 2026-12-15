'use strict';
var { checkOptions } = require('./utils');
var { doRestoreStream } = require('./restore-core');

module.exports = (options) => {
    checkOptions(options, {
        required: [ 'database', 'collection' ],
        fromType: 'buffer',
    });
    return doRestoreBuffer(options);
}

var doRestoreBuffer = async (bag) => {
    var { from, ...pass } = bag;
    await doRestoreStream({ ...pass, from: [ from ], source: 'buffer' });
}
