---
'frontstash': minor
---

`frontstash/storage`: migrations, `subscribe` with tab sync, and typed serialization.

- `version` (default `1`) and `migrate(old, fromVersion)`: every record of an older version is migrated once, on the store's first use or when it is read. `migrate` receives `{ [key]: oldValue }` and returns the store keys to save with the new version (so it can transform, rename or keep records); `undefined` deletes the record. A throwing `migrate` reports `onError(migration_failed)`, the record reads as missing and stays in place. Without `migrate`, older records are discarded; records from a newer version read as corrupt and are left alone.
- `subscribe(key, cb)` calls `cb(value, source)` after changes made by any store of this tab on the same storage (`'local'`) and on `storage` events from other tabs (`'other-tab'`). It returns an unsubscribe function. A throwing callback does not break the write or other subscribers.
- The default serializer keeps `Date`, `Map`, `Set`, `BigInt` and `undefined` in objects and arrays. Plain JSON values are stored exactly as before, so v0.2 data reads unchanged.
- `StashError` messages are now short (`"corrupt: app:theme"`); branch on `code`.
- Size limits: `frontstash/storage` 2.2 kB, root entry 3.5 kB (min+gzip).
