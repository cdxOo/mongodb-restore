'use strict';
var verifyCollectionsDontExist = require('./verify-collections-dont-exist');

// creates the collection when it does not exist yet (with "options",
// e.g. from dumped metadata); returns whether it was created
var tryCreateCollection = async (bag) => {
    var { dbHandle, collection, onCollectionExists, options } = bag;

    var doesntExist = await verifyCollectionsDontExist({
        dbHandle,
        collections: [ collection ],
        onCollectionExists
    })
    
    if (doesntExist) {
        await dbHandle.createCollection(collection, options);
    }
    return doesntExist;
}

module.exports = tryCreateCollection;
