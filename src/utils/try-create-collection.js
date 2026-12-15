'use strict';
var verifyCollectionsDontExist = require('./verify-collections-dont-exist');

var tryCreateCollection = async (bag) => {
    var { dbHandle, collection, onCollectionExists, options } = bag;

    var doesntExist = await verifyCollectionsDontExist({
        dbHandle,
        collections: [ collection ],
        onCollectionExists
    })
   
    var didCreate = false;
    if (doesntExist) {
        await dbHandle.createCollection(collection, options);
        didCreate = true;
    }
    return didCreate;
}

module.exports = tryCreateCollection;
