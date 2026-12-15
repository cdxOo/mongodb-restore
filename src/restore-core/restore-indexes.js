'use strict';

// creates the indexes from dumped metadata; "_id_" always exists and
// "ns" (written by older mongodump versions) is rejected by newer servers
var restoreIndexes = async (bag) => {
    var { dbHandle, collection, indexes = [] } = bag;

    var specs = (
        indexes
        .filter(it => it.name !== '_id_')
        .map(({ ns, ...spec }) => spec)
    );

    if (specs.length > 0) {
        await dbHandle.command({ createIndexes: collection, indexes: specs });
    }
}

module.exports = restoreIndexes;
