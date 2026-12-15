'use strict';
var { MongoClient } = require('mongodb');

var maybeConnectServer = async (bag) => {
    var { con, uri } = bag;
    var options = { useUnifiedTopology: true }

    var serverConnection = con || (
        await MongoClient.connect(uri, options)
    );
    
    return serverConnection;
}

module.exports = maybeConnectServer;
