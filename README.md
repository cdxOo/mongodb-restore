# @cdxoo/mongodb-restore

Simple pure js module to restore MongoDB dumps from BSON files. No extra tools required (i.e. mongo-tools).


## Installation

    npm install --save @cdxoo/mongodb-restore mongodb@4

The [mongodb driver](https://www.npmjs.com/package/mongodb) is a peer
dependency. Version 4.x (>= 4.17.2) is required.


## Resources

* [Changelog](https://github.com/cdxOo/mongodb-restore/blob/2.x/CHANGELOG.md)



## Usage

```javascript
const restore = require('@cdxoo/mongodb-restore'),
      uri = 'mongodb://127.0.0.1:27001/';

// restore multi-database dump
await restore.dump({
    uri,
    from: '../dumps/mydump/'
});

// restore single database
await restore.database({
    uri,
    database: 'my-database-name',
    from: '../dumps/mydump/db-1/'
});

// restore single collection
await restore.collection({
    uri,
    database: 'my-database-name',
    collection: 'foo',
    from: '../dumps/mydump/db-1/foo.bson'
});

// restore from a buffer containing bson
var myBuffer = fs.readFileSync('./foo.bson')
await restore.buffer({
    uri,
    database: 'my-database-name',
    collection: 'foo',
    from: myBuffer
});

// restore from a stream of bson, e.g. a file, a network
// response or anything else that yields node buffers
await restore.stream({
    uri,
    database: 'my-database-name',
    collection: 'foo',
    from: fs.createReadStream('./foo.bson')
});
```

## Parameters
```javascript
await restore.dump({
    con: await MongoClient.connect(uri),
                  // An existing mongodb connection to use.
                  // Either this or "uri" must be provided
    uri: 'mongodb://127.0.0.1:27001/',
                  // URI to the Server to use.
                  // Either this or "con" must be provided.
    from: '../dumps/my-dump',
                  // path to the server dump, contains sub-directories
                  // that themselves contain individual database
                  // dumps
    clean: true,   // wether the collections should be cleaned before
                  // inserting the documents from the dump files
                  // optional; default = true
    onCollectionExists: 'throw',
                  // how to handle collections that already exist
                  // on the server; when set to "throw" (default)
                  // the restore will throw an error;
                  // when set to "overwrite" the restore will proceed
                  // and insert the dump data to the collection
                  // (and remove existing items when clean == true)
                  // optional, default: 'throw'
                  // available options:
                  //    'throw'
                  //    'overwrite'
    filterDocuments: (doc) => (
        doc.status !== 'deleted'
    ),            // only restore documents for which this returns
                  // true; called with the document as read from
                  // the dump, before transformDocuments
                  // optional; default = restore all documents
    transformDocuments: (doc, { collection, database }) => {
        var transformed = doStuff(doc);
        return transformed;
    },            // transform the documents while restoring them
    restoreMetadata: true,
                  // also restore collection options (e.g. capped,
                  // validator) and indexes from the
                  // <collection>.metadata.json files of the dump,
                  // see "Metadata" below
                  // optional; default = false
    promoteValues: true,
                  // when true, numbers are converted to plain js
                  // numbers; set to false to keep their bson types
                  // (Int32, Double, Long) as they are in the dump,
                  // see "Number types" below
                  // optional; default = true
});

await restore.database({
    // same as in dump()
    con, uri, clean, onCollectionExists,
    filterDocuments, transformDocuments, restoreMetadata,
    promoteValues
    //
    
    database: 'my-database-name',
                  // name of the database that will be created
                  // on the mongodb server from the dump
    from: '../dumps/mydump/db-1/',
                  // path to the database dump directory
                  // should contain one or more bson files
                  // to restore
});

await restore.collection({
    // same as in database()
    con, uri, clean, onCollectionExists,
    filterDocuments, transformDocuments, promoteValues,
    
    database,
    //
    
    collection: 'my-collection-name',
                  // name of the collection that the documents
                  // will be restored into
    from: '../dumps/mydump/db-1/foo.bson',
                  // bson file containing the documents
                  // to be restored
    limit: 100,   // optionally you can choose to not
                  // restore all the documents but just
                  // the first e.g. 100; counts documents
                  // that passed filterDocuments
                  // optional; default = no limit
});

await restore.buffer({
    // same as in collection()
    con, uri, clean, onCollectionExists,
    filterDocuments, transformDocuments, promoteValues,

    database, collection, limit
    //
    
    from: myBuffer,
                  // a buffer with bson documents that was
                  // created somehere in advance
                  // e.g. by fs.readFileSync()
});

await restore.stream({
    // same as in collection()
    con, uri, clean, onCollectionExists,
    filterDocuments, transformDocuments, promoteValues,

    database, collection, limit
    //

    from: myStream,
                  // a node readable stream, async generator,
                  // array or any other (async) iterable that
                  // yields node buffers containing bson documents;
                  // documents may span multiple chunks
});
```

## Notes

* **Streams are closed by the restore.** Once a stream is passed to
  `restore.stream()` it belongs to the restore: it is closed
  (`destroy()`ed) when the restore ends, whether it succeeded, failed,
  stopped early because of `limit`, or failed before any data was read
  (e.g. invalid options or an existing collection).
* **Only node `Buffer` chunks are supported for now.** A stream that
  yields anything else (e.g. strings because `setEncoding()` was used)
  makes the restore fail. Plain `Uint8Array`s, e.g. from web streams
  like a `fetch()` body, might be supported in the future.
* **Failed restores can be partial.** Documents are read and inserted
  in batches, so when the input turns out to be corrupt or a stream
  fails part way through, the documents inserted up to that point
  stay in the collection. This applies to `collection()`, `buffer()`
  and `stream()`, and therefore also to `database()` and `dump()`.
  When a collection fails in `database()` or `dump()` the others are
  still restored; the first error is thrown once all of them are done.
* **Number types are not kept by default.** Numbers are converted to
  plain js numbers, so whole numbers are restored as `Int32` when they
  fit, even if they were `Double` or `Long` in the dump. Set
  `promoteValues: false` to keep the types. `filterDocuments` and
  `transformDocuments` then get `Int32`, `Double` and `Long` objects;
  convert them before use, e.g. `Number(doc.count) === 5`, since
  `doc.count === 5` is always false and `+` on a `Long` concatenates
  strings.
* **Metadata** (`restoreMetadata`, only `dump()` and `database()`):
  collection options are applied when a collection is created and
  indexes are created after its documents were inserted. Collections
  that already exist (`onCollectionExists: 'overwrite'`) are left as
  they are: neither their options nor their indexes are changed, a
  warning is emitted instead. Views are not restored; when a view
  comes with a bson file (e.g. written by `@cdxoo/mongodb-dump`) that
  file is skipped with a warning. Other collection types (e.g.
  time-series) are restored as plain collections without their
  metadata, also with a warning. Warnings are node process warnings
  (type `MongodbRestoreWarning`), printed to stderr by default and
  available via `process.on('warning', ...)`.
* **Archives are not supported.** Dumps created with
  `mongodump --archive` (a single file or stream containing multiple
  collections) cannot be restored; `dump()` and `database()` expect
  the directory layout of a regular `mongodump`.


## LICENSE

[MIT](LICENSE)
