'use strict';
var { checkOptions } = require('./utils');
var { doRestoreCollection } = require('./restore-core');

module.exports = (options) => {
    checkOptions(options, { required: [ 'database', 'collection' ] });
    // "metadata" is internal (restore.database() only) for now
    var { metadata, ...pass } = options;
    return doRestoreCollection(pass);
}
