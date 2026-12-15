'use strict';

// handle via process.on('warning', ...)
var emitWarning = (message, code) => {
    process.emitWarning(message, {
        type: 'MongodbRestoreWarning',
        code,
    });
}

module.exports = emitWarning;
