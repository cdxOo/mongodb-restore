'use strict';

// warnings go through node's process warnings: printed to stderr by
// default, can be handled via process.on('warning', ...)
var emitWarning = (message, code) => {
    process.emitWarning(message, {
        type: 'MongodbRestoreWarning',
        code,
    });
}

module.exports = emitWarning;
