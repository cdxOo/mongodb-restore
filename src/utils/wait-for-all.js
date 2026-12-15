'use strict';

// enables us to wait with error throwing
// until no other promise runs anymore
var waitForAll = async (promises) => {
    promises = [ ...promises ];
    try {
        return await Promise.all(promises);
    }
    finally {
        await Promise.allSettled(promises);
    }
}

module.exports = waitForAll;
