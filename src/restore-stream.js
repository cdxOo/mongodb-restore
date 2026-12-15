'use strict';
var { checkOptions } = require('./utils');
var { doRestoreStream } = require('./restore-core');

module.exports = (options) => {
    try {
        checkOptions(options, {
            required: [ 'database', 'collection' ],
            fromType: 'stream',
        });
    }
    catch (e) {
        // we own the stream once it is handed to us, even when the
        // options are invalid
        doRestoreStream.closeSource(options && options.from);
        throw e;
    }
    return doRestoreStream({ ...options, source: 'stream' });
}
