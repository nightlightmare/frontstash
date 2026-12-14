# frontstash

## 0.1.0

### Minor Changes

- 7232da9: First release: `frontstash/csv` and `frontstash/download`.
  
  - `frontstash/csv`: `toCSV`, `toCSVStream` (same output as `toCSV`) and `escapeCsvCell`. RFC 4180 quoting, UTF-8 BOM and `\r\n` by default, locale-aware `delimiter: 'auto'` and decimal separator, CSV-injection guard (numbers untouched), columns with `value` and `format`. Works in Node too.
  - `frontstash/download`: `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL` and `sanitizeFilename`. Object URLs are revoked about a second after the click, links are attached to the DOM, file names are sanitized, and downloads are no-ops with a dev warning during SSR.
  - The root entry re-exports both modules and `StashError`.
- ffeab7c: `frontstash/storage`: migrations, `subscribe` with tab sync, and typed serialization.
  
  - `version` (default `1`) and `migrate(old, fromVersion)`: every record of an older version is migrated once, on the store's first use or when it is read. `migrate` receives `{ [key]: oldValue }` and returns the store keys to save with the new version (so it can transform, rename or keep records); `undefined` deletes the record. A throwing `migrate` reports `onError(migration_failed)`, the record reads as missing and stays in place. Without `migrate`, older records are discarded; records from a newer version read as corrupt and are left alone.
  - `subscribe(key, cb)` calls `cb(value, source)` after changes made by any store of this tab on the same storage (`'local'`) and on `storage` events from other tabs (`'other-tab'`). It returns an unsubscribe function. A throwing callback does not break the write or other subscribers.
  - The default serializer keeps `Date`, `Map`, `Set`, `BigInt` and `undefined` in objects and arrays. Plain JSON values are stored exactly as before, so v0.2 data reads unchanged.
  - `StashError` messages are now short (`"corrupt: app:theme"`); branch on `code`.
  - Size limits: `frontstash/storage` 2.2 kB, root entry 3.5 kB (min+gzip).
- 5777fb1: Add `frontstash/storage`: `createStore` and `isStorageAvailable` (migrations, `subscribe` and extended serialization follow in v0.3).
  
  - Typed `get`/`set`/`update`/`remove`/`has`/`keys`/`clear`/`purgeExpired` under a `namespace:` prefix; `clear()` only touches its own namespace.
  - Backends `'local'`, `'session'`, `'memory'` or any `StorageLike`; availability is checked with a cached test write, and unavailable storage (SSR, sandboxed iframes, old Safari private mode) falls back to memory (`fallback: 'none'` to opt out). `store.backend` reports the storage in use.
  - TTL in milliseconds or as `'30s'`, `'15m'`, `'2h'`, `'7d'`; values are stored in a compact `{"v":1,"e":…,"d":…}` envelope.
  - Full quota is detected across browsers (`QuotaExceededError`, `code 22`, `NS_ERROR_DOM_QUOTA_REACHED`) and handled by `onQuotaExceeded`: evict expired entries (default), evict least recently used entries (reads refresh the last-use time at most once per minute per key), or throw. After failed eviction `set` returns `false` and reports via `onError`; it throws only with `'throw'`.
  - Corrupt data is reported via `onError` and reads as missing, so `get` returns your fallback.
  - The root entry re-exports the storage API.
