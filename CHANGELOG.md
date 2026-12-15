3.0.0-alpha.0 / unreleased
==================

  * BREAKING: the mongodb driver is now a peer dependency (^4.17.2) and
    has to be installed by your project; npm 7 and later do that
    automatically when it is missing
  * CHANGE: bson is no longer a dependency of its own; the one that
    comes with the mongodb driver is used instead


2.2.0 / 2026-12-15
==================

  * FEATURE: promoteValues option; set to false to keep number types
    (Int32, Double, Long) as they are in the dump; by default e.g.
    Double(1) and Long(1) are still restored as Int32
  * FIX: transformDocuments now gets { collection, database } as second
    argument in all functions; before, it was missing in
    restore.collection(), restore.buffer() and restore.stream(), and
    restore.database() did not pass the database
  * FIX: when a collection fails, restore.database() and
    restore.dump() now finish restoring the others before they throw
    the error and close the connection


2.1.0 / 2026-12-15
==================

  * FEATURE: restore.stream() restores from node streams or any
    (async) iterable of buffers
  * FEATURE: bson input is now read and inserted incrementally in
    batches instead of being loaded into memory at once
  * FEATURE: restore.dump() and restore.database() can restore
    collection options and indexes from dumped metadata
    (restoreMetadata: true)
  * FIX: restore.database() and restore.dump() now pass
    filterDocuments down to the collections
  * FIX: restore.buffer() now validates onCollectionExists
  * FIX: invalid options (e.g. non-function transformDocuments) now
    throw before anything is written to the database
  * FIX: restore.database() and restore.dump() no longer leave their
    connection open when "from" cannot be read
  * CHANGE: a corrupt file or failing stream can leave a partially
    restored collection (documents are inserted in batches)
  * CHANGE: corrupt bson input now raises an error naming the byte
    position
  * test files are no longer included in the published package
  * updated dev dependencies (chai, mocha, release-it)


2.0.1 / 2024-06-28
==================

  * README now states that no extra tools (i.e. mongo-tools) are
    required


2.0.0 / 2024-06-28
==================

  * BREAKING: required mongodb driver version is now 4.x
  * BREAKING: required node version is now >= 14
  * BREAKING: CollectionExists error was replaced with CollectionsExist
  * FEATURE: can now restore bson buffers directly
  * FEATURE: can now transform documents while restoring
  * FIX: when restoring multiple collections we check if none of the
    collections exist before restoring anything


1.2.0 / 2023-10-20
==================

  * fixtures dir is now ignored on pack; reducing published package size
  * updated mongodb driver version to 3.7.4 and bson version to 4.7.2
