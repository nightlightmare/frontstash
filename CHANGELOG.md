# frontstash

## 0.3.1

### Patch Changes

- d8e7346: Package metadata: the npm page now links to the docs site with the CSV, XLSX, import, storage and download demos; the package ships `llms.txt` and `llms-full.txt`; README updates. No code changes.

## 0.3.0

### Minor Changes

- 33c8f0c: Download: `copyToClipboard(data: string | Blob): Promise<boolean>`. Strings use
  `navigator.clipboard.writeText`, falling back to a synchronous `execCommand('copy')` from a temporary
  hidden textarea when the API is missing or rejects (focus and selection are restored). Blobs are
  written as a `ClipboardItem` of their type (`text/plain` when empty). Never rejects; resolves `false`
  on failure and on the server (with a dev warning). Exported from `frontstash/download` and the root.
- 7440e37: Add `saveStream(stream, filename, opts?)` to `frontstash/download` (and the root): streams a
  `ReadableStream` of strings or bytes to disk through the File System Access API picker in
  Chromium, with an in-memory download fallback elsewhere (`fallback: 'none'` to opt out). Resolves
  `'saved' | 'downloaded' | 'cancelled' | 'unsupported'`; supports `signal`, and an abort or write
  error leaves no partial file.
- 14ce997: Storage: `compress` option for `createAsyncStore` (`true` or `{ minSize }`, default 1024 bytes).
  Values are serialized (typed JSON by default, or your `serialize`/`deserialize`), encoded as UTF-8
  and compressed with `deflate-raw` through `CompressionStream` once they reach `minSize`, which
  shrinks large text and JSON several times over. Every record says how it was stored, so plain,
  uncompressed and compressed records mix in one namespace and stay readable when the option is
  turned on or off. Without `CompressionStream` values are stored uncompressed. A top-level `Blob`,
  `ArrayBuffer` or typed array under `compress` rejects `set` with a `TypeError`.
- 13e6cfd: Storage: `encrypt: { key }` option for `createAsyncStore`. Values are encrypted with AES-GCM
  through WebCrypto (after `compress` when both are on), each write with a fresh random IV and bound
  to its `"namespace:key"`, so a record copied to another key does not decrypt. `key` is a
  `CryptoKey` or a function returning one, called once on first use; if it rejects, the operation
  reports `unavailable`, fails softly and the next call tries again. Encryption fails closed: without
  `crypto.subtle` `set` resolves `false` and plaintext is never written. A wrong key or tampered data
  reads as `corrupt`. Versions, expiry and LRU times stay in clear, so `purgeExpired()` and eviction
  work without the key, and records written before encryption was turned on stay readable and are
  encrypted on their next write. The README explains what this protects against (a copied profile,
  backup or disk without the key) and what it does not (XSS, extensions, malware, anyone with the
  key, a key kept in the same profile), with PBKDF2 and non-extractable key recipes.
- 6e756b0: XLSX: new subpath `frontstash/xlsx` with `toXLSX(rows, opts?)` and `downloadXLSX(rows, filename, opts?)`,
  dependency-free Excel workbooks (one sheet, data and basic cell types). Strings are inline text
  (never formulas), numbers, safe bigints and booleans are typed cells, and `Date` values and typed
  `'date'`/`'datetime'` columns become real dates in `timeZone`, shown in the reader's date format.
  Takes the CSV `columns` (including `type`), `header`, `sheetName`, `timeZone`, `compress` and
  `signal`; rows may be an async iterable. Excel's limits (1 048 576 rows, 16 384 columns, 32 767
  characters in a cell) reject with a `RangeError`. `toXLSX` works in any runtime; `downloadXLSX` is
  a no-op on the server. Not re-exported from the root entry. About 2.7 kB min+gzip.

## 0.2.0

### Minor Changes

- 8170206: CSV: new `parseCSV(input, opts?)` in `frontstash/csv` (and the root) for importing files from
  Excel and 1C. It takes a string or bytes (`await file.arrayBuffer()`), detects the encoding (BOM,
  UTF-8, then `windows-1251` or `windows-1252`) and the delimiter (`;` `,` tab `|`), parses leniently
  like Excel and returns `{ rows, headers, delimiter, encoding }`. Rows are objects keyed by the
  header line, or `string[][]` with `header: false`. Explicit `delimiter` and any `TextDecoder`
  `encoding` label are accepted. About 0.9 kB min+gzip when imported alone.
- e723529: CSV typed columns: `Column.type` (`'number'`, `'date'`, `'datetime'`) with the new `dateFormat` (`'iso'` or `'locale'`) and `timeZone` options in `toCSV`, `toCSVStream` and `downloadCSV`. Numeric strings in `'number'` columns become real numbers with the locale's decimal separator; dates become `YYYY-MM-DD[ HH:mm:ss]` wall time that Excel and LibreOffice read as dates. Untyped `Date` cells are unchanged.
- 5af35bd: Download: `toZip(files, opts?)` and `downloadZip(files, filename, opts?)`, dependency-free ZIP
  archives. Entries are `{ name, data, lastModified? }` or `File`s; names are UTF-8, split into
  folders on `/` and `\`, cleaned of `.`/`..` segments and sanitized, and repeated paths get ` (2)`.
  Each entry is deflated through `CompressionStream` when that makes it smaller, else stored.
  `opts.signal` aborts with `signal.reason` and no download; more than 65 535 entries or 4 GiB
  rejects with a `RangeError`. `toZip` works in any runtime; `downloadZip` is a no-op on the server.
  Exported from `frontstash/download` and the root.
- 700b22b: Storage: `createAsyncStore()`, the `createStore` API over IndexedDB with Promises. Values are kept as
  structured clones, so `Blob`, `File`, `ArrayBuffer`, `Date`, `Map`, `Set` and `BigInt` are stored
  natively; TTL, versions and migrations, schemas (async validators too), quota policies and
  namespaces work as in `createStore`. `update` is atomic across tabs (Web Locks), `subscribe` hears
  other tabs through `BroadcastChannel`, and an unavailable IndexedDB (server, private modes, blocked
  opens) falls back to memory with `onError('unavailable')`. Exported from `frontstash/storage` and
  the root.
- a8c0315: Storage: `cookieStorage()`, a `StorageLike` over cookies for data the server needs during SSR. Use
  it as a store backend in the browser (`createStore({ namespace, backend: cookieStorage() })`) and
  read the same typed values on the server from the request's `Cookie` header
  (`cookieStorage({ cookie })`, a read-only snapshot). A cookie the browser drops for being too large
  makes `set` return `false` with `onError('quota')`. Exported from `frontstash/storage` and the root.
- 8ee858a: Storage: validate values on read with any Standard Schema library through the new `schema` option
  of `createStore` (`schema: { theme: z.enum(['light', 'dark']) }`). Invalid data is reported as
  `corrupt` with the issues as `cause` and reads as missing; the schema's output is returned but never
  written back; writes are not validated. The store type is inferred from `schema` when no type
  argument is given. The `StandardSchemaV1` type is exported from `frontstash/storage` and the root.
  
  `StashError.message` is now just the key or storage name (it no longer repeats the code); branch on
  `code` as before.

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
