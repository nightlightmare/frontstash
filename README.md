# 🗄️ frontstash

[![npm](https://img.shields.io/npm/v/frontstash)](https://www.npmjs.com/package/frontstash)
[![downloads](https://img.shields.io/npm/dm/frontstash)](https://www.npmjs.com/package/frontstash)
[![GitHub stars](https://img.shields.io/github/stars/nightlightmare/frontstash)](https://github.com/nightlightmare/frontstash/stargazers)
[![bundle size](https://img.shields.io/bundlejs/size/frontstash)](https://bundlejs.com/?q=frontstash)
[![CI](https://github.com/nightlightmare/frontstash/actions/workflows/ci.yml/badge.svg)](https://github.com/nightlightmare/frontstash/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fnightlightmare%2Ffrontstash%2Fbadges%2Fcoverage.json)](https://github.com/nightlightmare/frontstash/actions/workflows/ci.yml)
[![provenance](https://img.shields.io/badge/npm-provenance-blue)](https://www.npmjs.com/package/frontstash#provenance)
[![zero deps](https://img.shields.io/badge/dependencies-0-brightgreen)](https://www.npmjs.com/package/frontstash?activeTab=dependencies)
[![license](https://img.shields.io/npm/l/frontstash)](https://github.com/nightlightmare/frontstash/blob/main/LICENSE)

**Store it, export it, download it.** Typed browser storage that never crashes your app, CSV and XLSX that open correctly in Excel in any locale, and one-line file downloads that clean up after themselves. Zero dependencies, SSR-safe, tree-shakable.

```sh
npm i frontstash
```

**Try it:** [live demos](https://nightlightmare.github.io/frontstash/): a naive CSV next to a frontstash CSV in Excel, XLSX export, CSV import from Excel and 1C, and storage that survives private mode.

## Typed storage with TTL, migrations and tab sync

```ts
import { createStore } from 'frontstash/storage'

type Schema = {
  theme: 'light' | 'dark'
  draft: { title: string; body: string }
  recent: string[]
}

const store = createStore<Schema>({
  namespace: 'myapp',
  version: 2,
  // v1 kept the list under `history`: rename it, keep everything else as is.
  migrate: (old, from) =>
    from === 1 && 'history' in (old as object)
      ? { recent: (old as { history: string[] }).history }
      : (old as Partial<Schema>),
})

store.set('draft', { title: 'Hi', body: '…' }, { ttl: '7d' })
store.get('theme', 'light') // typed: 'light' | 'dark'
store.update('recent', (list = []) => [...list, 'item'].slice(-10))
store.subscribe('theme', (t) => applyTheme(t)) // fires for this tab and other tabs
```

Validate what comes back with any [Standard Schema](https://standardschema.dev) library (Zod,
Valibot, ArkType, …); the store's types are inferred from the schemas:

```ts
import { z } from 'zod'

const prefs = createStore({
  namespace: 'prefs',
  schema: {
    theme: z.enum(['light', 'dark']),
    fontSize: z.number().int().min(8).max(48).default(14),
  },
})

prefs.get('theme') // 'light' | 'dark' | undefined; a hand-edited 'blue' reads as missing (onError: corrupt)
```

- Never crashes your app: private mode, sandboxed iframes, corrupted data and failing migrations fall back gracefully, and a full quota frees expired entries first
- TTL per key: `30s`, `15m`, `2h`, `7d` or milliseconds
- `Date`, `Map`, `Set`, `BigInt` and `undefined` survive the round trip
- Namespaced: `clear()` only touches your own keys
- Works during SSR (falls back to memory)

## Large data: IndexedDB

`localStorage` holds ~5 MB of strings. For files, big lists or offline drafts, `createAsyncStore`
offers the same API over IndexedDB, with Promises:

```ts
import { createAsyncStore } from 'frontstash/storage'

const files = createAsyncStore<{ avatar: Blob; drafts: Map<string, string>; visits: number }>({
  namespace: 'myapp',
})

await files.set('avatar', blob, { ttl: '30d' }) // Blobs, Files, ArrayBuffers are stored as they are
await files.get('avatar') // Blob | undefined
await files.update('visits', (n = 0) => n + 1) // atomic, even across tabs
files.subscribe('drafts', (d, source) => render(d)) // 'local' | 'other-tab'
await files.backend // 'indexeddb', or 'memory' when IndexedDB is unavailable
```

- Values are stored as structured clones: `Blob`, `File`, `ArrayBuffer`, typed arrays, `Date`,
  `Map`, `Set`, `BigInt` come back as they went in, without serializing
- TTL, versions and migrations, schemas (async validators too), quota policies and namespaces work
  as in `createStore`
- `update` runs under a [Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API), so
  increments from two tabs are never lost
- Opens lazily; private modes, sandboxed iframes and the server fall back to memory

Browsers may evict IndexedDB data of sites the user rarely visits. To ask for durable storage:

```ts
if (await navigator.storage?.persist?.()) console.log('stored data will not be evicted')
```

## CSV that Excel actually understands

```ts
import { downloadCSV } from 'frontstash'

downloadCSV(orders, 'orders.csv', {
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'customer', header: 'Customer' },
    { header: 'Total', value: (o) => o.total },
  ],
})
```

- UTF-8 BOM, so non-Latin text isn't garbled
- Picks `;` or `,` automatically based on the user's locale, like Excel does, and writes numbers with the matching decimal separator
- RFC 4180 quoting for delimiters, quotes, line breaks and leading/trailing spaces
- **CSV injection protection** on by default: text cells starting with `=`, `+`, `-`, `@`, tab or CR get a `'` prefix; numbers are left alone, so negatives stay numbers
- Streaming mode for large exports: `toCSVStream(rows)`
- Typed columns: numeric strings from an API become real numbers, dates become cells Excel and LibreOffice read as dates

```ts
toCSV(orders, {
  timeZone: 'Europe/Moscow', // wall time of dates; default: the runtime's zone
  columns: [
    { key: 'amount', header: 'Amount', type: 'number' }, // '12.50' → 12,5 in ru-RU, not guarded
    { key: 'createdAt', header: 'Created', type: 'datetime' }, // → 2024-01-02 23:30:05
    { key: 'dueDate', header: 'Due', type: 'date' }, // Date, epoch ms or a date string → 2024-01-31
  ],
})
```

Tested in CI by converting the output to XLSX with LibreOffice in Russian and English locale settings, and by hand in Excel, Numbers and Google Sheets before major releases ([checklist](https://github.com/nightlightmare/frontstash/blob/main/docs/excel-checklist.md)).

**`frontstash/csv` also works in Node** (and Bun, Deno): generate CSV on the server with the same Excel-friendly defaults.

## Straight to Excel: XLSX

```ts
import { downloadXLSX, toXLSX } from 'frontstash/xlsx'

await downloadXLSX(orders, 'orders.xlsx', {
  sheetName: 'Orders',
  timeZone: 'Europe/Moscow', // wall time of dates; default: the runtime's zone
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'sku', header: 'SKU' }, // '007' stays '007': text is text
    { key: 'amount', header: 'Amount', type: 'number' }, // '12.50' → the number 12.5
    { key: 'createdAt', header: 'Created', type: 'datetime' },
    { key: 'dueDate', header: 'Due', type: 'date' },
  ],
})
const blob = await toXLSX(orders) // also works in Node, Bun and Deno
```

A real `.xlsx` workbook without SheetJS: a minimal SpreadsheetML generator for data and basic cell types, about 2.7 kB min+gzip, in its own subpath. No delimiter, decimal separator or encoding to guess, so it opens the same in every Excel locale, and it keeps what CSV cannot: leading zeros, long digit strings and text that looks like a formula or a date stay text.

- Strings are inline text, never formulas, so there is nothing to inject and no `'` guard; numbers, safe bigints and booleans are typed cells; objects become JSON text
- `Date` values and `'date'`/`'datetime'` columns become real dates, shown in the reader's own date format (built-in formats 14 and 22); dates Excel cannot show (before 1900, after 9999) are written as `YYYY-MM-DD HH:mm:ss` text
- `null`, `undefined`, `''`, `NaN` and `±Infinity` leave the cell empty; `format` output is text
- Characters XML cannot carry (control characters, lone surrogates) are dropped; everything else is kept, including text that looks like an XML escape (`_x0041_`)
- Excel's limits are enforced, not silently cut: more than 1 048 576 rows (header included), 16 384 columns or 32 767 characters in a cell rejects with a `RangeError`
- Rows may be an async iterable; `signal` aborts between rows and while zipping, and nothing is downloaded

**Not in the root import:** `frontstash/xlsx` is only available from its own subpath, so `import … from 'frontstash'` (and CommonJS `require('frontstash')`, which cannot tree-shake) stays as small as before.

## Import CSV from Excel and 1C

```ts
import { parseCSV } from 'frontstash/csv'

input.addEventListener('change', async () => {
  const file = input.files?.[0] // <input type="file" accept=".csv,text/csv">
  if (!file) return
  const { rows, headers, delimiter, encoding } = parseCSV(await file.arrayBuffer())
  // rows: [{ Номенклатура: 'Скрепки', Цена: '45,90' }, …]; delimiter: ';'; encoding: 'windows-1251'
})
```

Give it the file's bytes and it works out the rest. The encoding comes from the BOM (UTF-8, UTF-16LE/BE) if there is one; otherwise the bytes are tried as strict UTF-8, and if that fails they are read as `windows-1251` (Cyrillic, as saved by 1C and old Russian Excel) when bytes `0xC0–0xFF` make up at least 30% of the letters, else as `windows-1252` (Western European). Pass `encoding: 'koi8-r'` or any other `TextDecoder` label to skip detection. The delimiter is the one of `;` `,` tab `|` that occurs the same non-zero number of times on the most of the first 10 records (outside quotes), so decimal commas don't fool it; ties go to the higher count, then to `;`. Parsing is lenient like Excel: it never throws on content, keeps cells as strings (no trimming, no number conversion, a leading `'` stays) and skips empty lines.

Result: `{ rows, headers, delimiter, encoding }`. With `header: false`, `rows` are `string[][]` and `headers` is `undefined`; with the default `header: true`, rows are objects keyed by the first record, missing cells are `''` and extra cells are dropped. `encoding` is `null` for string input.

## Downloads in one line

```ts
import { downloadFile, downloadJSON } from 'frontstash/download'

downloadJSON(state, 'backup.json')
downloadFile(blob, 'report.pdf')
```

Object URLs are revoked at the right moment (not too early for Safari, never leaked), the temporary link is attached to the DOM so Firefox downloads too, and file names are sanitized. On the server every `download*` is a no-op with a dev warning.

### ZIP archives

```ts
import { toCSV } from 'frontstash/csv'
import { downloadZip, toZip } from 'frontstash/download'

await downloadZip(
  [
    { name: 'orders.csv', data: toCSV(orders) },
    { name: 'images/logo.png', data: logoBlob, lastModified: new Date(2024, 0, 1) },
    fileFromInput, // a File keeps its name and lastModified
  ],
  'export.zip',
  { signal },
)
const blob = await toZip(files, { compress: false }) // also works in Node, Bun and Deno
```

No dependencies: entries are deflated with the browser's `CompressionStream` when that makes them smaller, and stored otherwise. Names are UTF-8; `/` and `\` make folders, `..` and `.` segments are dropped and each segment is sanitized, so nothing escapes the extraction folder; a repeated path becomes `name (2).ext`. Aborting `signal` rejects with its reason and nothing is downloaded. Archives are limited to 65 535 entries and 4 GiB (no ZIP64): beyond that `toZip` rejects with a `RangeError`.

### Large files

```ts
import { toCSVStream } from 'frontstash/csv'
import { saveStream } from 'frontstash/download'

button.onclick = async () => {
  // Call it directly from the click handler: no `await` before it, the picker needs the click.
  const result = await saveStream(toCSVStream(rows), 'orders.csv', { mime: 'text/csv', signal })
  // 'saved' | 'downloaded' | 'cancelled' | 'unsupported'
}
```

`saveStream` takes a `ReadableStream` of strings (written as UTF-8) or bytes. In Chromium it opens the "Save as" picker (`showSaveFilePicker`) and writes chunks straight to disk, so a multi-gigabyte export never sits in memory: `'saved'`, or `'cancelled'` when the user closes the picker. Firefox and Safari have no picker; there, and in cross-origin iframes, the stream is collected into a Blob in memory and downloaded as usual: `'downloaded'`. Pass `fallback: 'none'` to refuse buffering: the stream is cancelled and the call resolves `'unsupported'`, so you can offer something else (a server-side export, a smaller range). On abort or a write error the half-written file is discarded, the source is cancelled and the promise rejects. On the server it resolves `'unsupported'` with a dev warning.

## Copy to clipboard

```ts
import { copyToClipboard } from 'frontstash/download'

button.addEventListener('click', async () => {
  const ok = await copyToClipboard(shareLink) // true or false, never throws
  toast(ok ? 'Copied' : 'Press Ctrl+C to copy')
})

await copyToClipboard(new Blob([html], { type: 'text/html' }))
```

**Call it from a user gesture** (a click or key handler), before any `await`: browsers only let a page write to the clipboard right after the user interacts with it.

Text goes through `navigator.clipboard.writeText`. Where that API is missing (plain `http:` pages, old browsers) or refuses, the text is copied the old way, with `document.execCommand('copy')` from a temporary hidden `<textarea>`; the page's focus and selection are put back afterwards. A Blob is written as a `ClipboardItem` of its own type (`text/plain` when it has none) and has no fallback. Only `text/plain`, `text/html` and `image/png` are portable clipboard types: other types fail in some browsers, and the call resolves `false`. On the server it resolves `false` with a dev warning.

## API

| Import                | Functions                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `frontstash/storage`  | `createStore`, `createAsyncStore`, `isStorageAvailable`, `cookieStorage`                                                                  |
| `frontstash/csv`      | `toCSV`, `toCSVStream`, `escapeCsvCell`, `parseCSV`                                                                                       |
| `frontstash/download` | `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL`, `sanitizeFilename`, `toZip`, `downloadZip`, `copyToClipboard`, `saveStream` |
| `frontstash/xlsx`     | `toXLSX`, `downloadXLSX` (not re-exported from the root)                                                                                  |
| `frontstash`          | everything above except `frontstash/xlsx`, plus `StashError`                                                                              |

### `frontstash/storage`

```ts
createStore<S extends Record<string, unknown>>(opts: StoreOptions<S>): Store<S>
createAsyncStore<S extends Record<string, unknown>>(opts: AsyncStoreOptions<S>): AsyncStore<S> // see below
isStorageAvailable(kind: 'local' | 'session'): boolean
cookieStorage(opts?: CookieOptions): StorageLike // a backend over cookies, see "Cookies for SSR"
```

| Option            | Default           | Meaning                                                                                                |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------ |
| `namespace`       | required          | key prefix: `theme` is stored as `myapp:theme`; non-empty, no `:`                                      |
| `backend`         | `'local'`         | `'local'`, `'session'`, `'memory'` or any `StorageLike`                                                |
| `fallback`        | `'memory'`        | used when `'local'`/`'session'` is unavailable; `'none'` drops writes                                  |
| `onQuotaExceeded` | `'evict-expired'` | `'evict-expired'`, `'evict-lru'` (expired first, then least recently used) or `'throw'`                |
| `version`         | `1`               | current data format version, stored with every record                                                  |
| `migrate`         | none              | `(old, fromVersion) => patch \| undefined`: upgrades records of an older version                       |
| `onError`         | none              | receives a `StashError` with code `corrupt`, `quota`, `unavailable` or `migration_failed`              |
| `schema`          | none              | `{ [key]: StandardSchema }`: validates values on read; invalid data is corrupt; infers `S`             |
| `serialize`       | typed JSON        | turns the stored envelope into a string; the default keeps `Date`, `Map`, `Set`, `BigInt`, `undefined` |
| `deserialize`     | typed JSON        | turns a stored string back into the envelope                                                           |

```ts
store.get(key) // value, or undefined when missing, expired or corrupt
store.get(key, fallback) // value, or the fallback
store.set(key, value, { ttl }) // false when it could not be stored; ttl: ms or '30s' | '15m' | '2h' | '7d'
store.update(key, (prev) => next, { ttl }) // keeps the remaining TTL unless a new one is given
store.remove(key)
store.has(key)
store.keys() // live keys of this namespace
store.clear() // removes every key of this namespace, nothing else
store.purgeExpired() // removes expired entries, returns how many
const off = store.subscribe(key, (value, source) => {}) // source: 'local' | 'other-tab'; off() unsubscribes
store.backend // 'local' | 'session' | 'memory' | 'custom': the storage actually in use
```

- **Nothing runs at import or creation.** The backend is picked on the first call, so stores can be created at module level in SSR code; on the server they work in memory.
- **Availability** is checked with a test write (the object alone proves nothing in old Safari private mode) and cached. Unavailable storage triggers `onError(unavailable)` once and falls back to a private in-memory store.
- **Stored format:** `{"v":1,"e":1735689600000,"d":<value>}` (`v` the version, `e` only with a TTL). Plain JSON values are stored as plain JSON; `Date`, `Map`, `Set`, `BigInt` and `undefined` become strings tagged with a leading `\0`. `set(key, undefined)` removes the key.
- **Corrupt data** (invalid JSON, a value without the envelope, a record from a newer `version`) triggers `onError(corrupt)` and reads as missing; it stays in place until overwritten.
- **Schemas** (`schema`) are validated on read only: `get`, `has`, `update`'s `prev`, `keys()` and `subscribe` values, after expiry and migration. Writes are not validated (TypeScript already checks them). A value that fails is corrupt: `onError(corrupt)` with the schema's issues as `cause`, it reads as missing and stays in place (`keys()` skips it silently). The schema's output is returned, so defaults and coercions apply, but it is never written back. Keys without a schema are not checked. Validators must be synchronous: an async one throws a `TypeError` (use `createAsyncStore`). Without a type argument, `S` is inferred from `schema`.
- **Migrations.** When `version` goes up, each older record is passed to `migrate` once, as `{ [key]: oldValue }`, together with its version. Return the store keys to save with the new version: the same key to transform it, another key to rename it, `old` to keep it, or `undefined` to delete it. All older records of the namespace are migrated on the store's first use; ones written later by a tab on the old version are migrated when read. If `migrate` throws, `onError(migration_failed)` fires, the record reads as missing and stays in place. Without `migrate`, older records are discarded.
- **`subscribe`** fires after every successful `set`, `update`, `remove`, `clear` and LRU eviction made by any store of this tab on the same storage (`'local'`), and on `storage` events from other tabs (`'other-tab'`; Web Storage only). The callback gets the value as `get` returns it (`undefined` once removed). Expiry and migrations do not notify. A throwing callback does not affect the write or other subscribers.
- **Full quota** (`QuotaExceededError`, `code 22`, `NS_ERROR_DOM_QUOTA_REACHED`): expired entries of the namespace are evicted and the write is retried; with `'evict-lru'` the least recently used entries go next (last use is recorded on write and refreshed by `get` at most once a minute per key, so reads do not cause a write and a cross-tab `storage` event each time). If it still does not fit, `onError(quota)` fires and `set` returns `false`. Only `'throw'` makes `set` throw.

#### `createAsyncStore` (IndexedDB)

Every `Store` method returns a Promise of the same result; `subscribe` stays synchronous and
`backend` is a `Promise<'indexeddb' | 'memory'>`. Options are those of `createStore` without custom
backends (`serialize`/`deserialize` only apply with `compress` or `encrypt`, see below), plus:

| Option     | Default        | Meaning                                                                        |
| ---------- | -------------- | ------------------------------------------------------------------------------ |
| `backend`  | `'indexeddb'`  | `'indexeddb'` or `'memory'` (a private in-memory map)                          |
| `database` | `'frontstash'` | IndexedDB database name; stores of all namespaces share it                     |
| `fallback` | `'memory'`     | used when IndexedDB is unavailable; `'none'` makes writes resolve to `false`   |
| `schema`   | none           | as in `createStore`, and asynchronous validators are awaited                   |
| `compress` | `false`        | `true` or `{ minSize }`: deflate-raw values of at least `minSize` bytes (1024) |
| `encrypt`  | none           | `{ key }`: AES-GCM with a `CryptoKey` or a function returning one (see below)  |

- **Layout:** one database (version 1) with one object store `kv`; keys are `"namespace:key"` and
  values the envelope `{ v, e?, a?, d }` as a structured clone, so `d` is your value itself.
- **Clone errors:** a value IndexedDB cannot clone (a function, a symbol, a DOM node) rejects `set`
  and `update` with the browser's `DataCloneError`. Everything else that goes wrong (a full disk, a
  lost connection) is reported through `onError` and never rejects.
- **`update`** reads, calls `fn` and writes under the Web Lock
  `frontstash:<database>:<namespace>:<key>` (in-tab queue without Web Locks); `fn` must be
  synchronous.
- **Availability:** the database is opened on the first call. No `indexedDB` (server, some
  embedded browsers), an open error, a `SecurityError`, or an open blocked for more than 3 s
  triggers `onError(unavailable)` and a private in-memory fallback that also stores structured
  clones. A connection the browser closes (Safari in background tabs) is reopened on the next call.
- **`subscribe`** fires for changes made by any store of this tab on the same database, and for
  other tabs through `BroadcastChannel('frontstash:<database>')`, listened to only while there are
  subscriptions. Memory stores do not sync.
- **Compression** (`compress`) pays off for text and JSON of about 1 KB and more (lists, drafts,
  cached API responses): values are serialized (`serialize`, default typed JSON as in
  `createStore`), encoded as UTF-8 and, from `minSize` bytes (default 1024), compressed with
  `deflate-raw` through `CompressionStream`; the record then holds bytes and a flag. Smaller values
  are stored as uncompressed bytes. Without `CompressionStream` (or its `'deflate-raw'` format)
  values are stored uncompressed; a compressed record read where `DecompressionStream` is missing
  is corrupt. Records are decoded by their own flags, so switching `compress` on or off keeps
  existing data readable. **Blobs are not supported:** a top-level `Blob`, `ArrayBuffer` or typed
  array rejects `set` with a `TypeError`, and nested ones would be lost by JSON, so keep binary
  data in a store without `compress` (it is compressed already in most formats anyway).

  ```ts
  const cache = createAsyncStore<{ feed: Post[] }>({ namespace: 'cache', compress: true })
  ```

##### Encryption

`encrypt: { key }` encrypts every value with AES-GCM through WebCrypto before it is stored. `key`
is an AES-GCM `CryptoKey` with the `encrypt` and `decrypt` usages, or a function returning one
(sync or async). frontstash has no key helpers: where the key comes from is the part that decides
what encryption is worth (see the threat model below).

```ts
const vault = createAsyncStore<{ notes: Note[] }>({
  namespace: 'vault',
  encrypt: { key: () => getKey() }, // called once, on first use
  onError: (e) => console.warn(e.code, e.cause),
})
```

- **Format:** the value is serialized (`serialize`, default typed JSON), encoded as UTF-8,
  compressed when `compress` is on, then encrypted with a random 12-byte IV per write and a
  128-bit tag; `d` holds IV ‖ ciphertext and the record's flags say it is encrypted. The full key
  `"namespace:key"` is authenticated as additional data, so a record copied to another key (or
  namespace) does not decrypt. As with `compress`, top-level Blobs and binary values reject with a
  `TypeError`.
- **In clear:** `v`, `e` and `a` (version, expiry, last use) stay readable, so expiry,
  `purgeExpired()` and LRU eviction work without the key.
- **The key function** runs once, on the first read or write that needs it, and the key is
  cached. If it throws or rejects (no session yet, the user cancelled a passphrase prompt), that
  call reports `onError(unavailable)` and fails softly (`set` resolves `false`, `get` resolves the
  fallback); the next call asks again.
- **Fails closed:** without `crypto.subtle` (an insecure `http:` context, some embedded
  browsers) `set` resolves `false` with `onError(unavailable)`, encrypted records read as corrupt,
  and nothing is ever written in plaintext.
- **A wrong key or tampered data** reads as corrupt (`onError(corrupt)`, `cause` is the
  `OperationError`; AES-GCM cannot tell the two apart) and the record stays in place.
- **Turning it on later** keeps existing plain records readable; each is encrypted on its next
  write. To encrypt everything at once, bump `version` with a pass-through migration:
  `migrate: (old) => old`.

**Threat model.** Encryption protects stored values at rest against someone who copies the
browser profile, a backup or the disk **and does not have the key**. That holds only when the key
is not stored with the data: derive it from a passphrase the user types, or fetch it from your
server after login. It does **not** protect against:

- XSS or a malicious browser extension: they run in your page and use the key just as your code
  does;
- malware on a running machine;
- anyone who has the key;
- a key kept in the same browser profile: a non-extractable `CryptoKey` in IndexedDB cannot be
  exported by scripts, but its material is still in the profile, next to the data.

Keys, value sizes, versions, expiry times and when values were written are not hidden.

**Recipe: a key from a passphrase** (PBKDF2 with SHA-256, 600 000 iterations as OWASP recommends,
and a random salt). The salt is not secret; store it next to the data and reuse it, or the same
passphrase will give a different key.

```ts
async function keyFromPassphrase(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable
    ['encrypt', 'decrypt'],
  )
}

const salts = createAsyncStore<{ salt: Uint8Array }>({ namespace: 'vault-salt' })
let salt = await salts.get('salt')
if (!salt) await salts.set('salt', (salt = crypto.getRandomValues(new Uint8Array(16))))

const vault = createAsyncStore<{ notes: Note[] }>({
  namespace: 'vault',
  encrypt: { key: () => keyFromPassphrase(askPassphrase(), salt) },
})
```

**Recipe: a generated non-extractable key** kept in IndexedDB. Scripts cannot read its bytes, so
a copied value cannot be decrypted elsewhere without the profile; but the key lives in the same
profile as the data, so this does not protect against someone who copies the whole profile (see
above). It is useful against casual inspection and for data that must not leave the device.

```ts
function keyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('app-keys', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('keys')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

async function deviceKey(): Promise<CryptoKey> {
  const db = await keyDb()
  const tx = (mode: IDBTransactionMode) => db.transaction('keys', mode).objectStore('keys')
  const stored = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const r = tx('readonly').get('main')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  if (stored) return stored
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  tx('readwrite').put(key, 'main') // a CryptoKey is stored as a structured clone
  return key
}

const store = createAsyncStore<{ draft: string }>({
  namespace: 'drafts',
  encrypt: { key: deviceKey },
})
```

### `frontstash/csv`

```ts
toCSV<R extends object>(rows: Iterable<R>, opts?: CsvOptions<R>): string
toCSVStream<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: CsvOptions<R>): ReadableStream<string>
escapeCsvCell(value: unknown, opts?: { delimiter?; injectionGuard?; quote? }): string
```

`toCSVStream` emits one chunk per row and its output is identical to `toCSV`. Pipe it through `TextEncoderStream` to get bytes.

| Option             | Default                        | Meaning                                                           |
| ------------------ | ------------------------------ | ----------------------------------------------------------------- |
| `columns`          | keys of the first row          | `{ key?, header, value?(row), format?(v), type? }[]`, in order    |
| `delimiter`        | `'auto'`                       | `','`, `';'`, `'\t'`, or `'auto'` (`;` for decimal-comma locales) |
| `decimalSeparator` | `'auto'`                       | separator for `number` cells; `'auto'` follows `locale`           |
| `locale`           | `navigator.language` or `'en'` | used by the `'auto'` options                                      |
| `eol`              | `'\r\n'`                       | or `'\n'`; no trailing line break                                 |
| `bom`              | `true`                         | prepend the UTF-8 BOM                                             |
| `header`           | `true`                         | write the header line                                             |
| `quote`            | `'auto'`                       | `'all'` quotes every cell                                         |
| `injectionGuard`   | `true`                         | `'` prefix for text starting with `=`, `+`, `-`, `@`, tab, CR     |
| `dateFormat`       | `'iso'`                        | `'date'`/`'datetime'` columns: `'iso'` or `'locale'` (see below)  |
| `timeZone`         | the runtime's zone             | IANA zone for the wall time of `'date'`/`'datetime'` columns      |

Cells: `null`/`undefined` → empty, `Date` → ISO 8601 (`toISOString()`), objects → JSON. The output of `format` is text and is guarded like any other string.

Column `type` (ignored when the column has `format`):

| `type`       | Cell                                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `'number'`   | numbers and bigints as usual; a non-empty numeric string (`'-5'`, `'12.5'`) becomes a number with the locale's decimal separator and no injection guard; anything else is text |
| `'date'`     | a `Date`, epoch milliseconds or a date string: `'iso'` → `2024-01-02`, `'locale'` → the locale's numeric short date (`02.01.2024` in `ru-RU`, `1/2/2024` in `en-US`)           |
| `'datetime'` | the same plus ` HH:mm:ss` (24 h): `2024-01-02 23:30:05`                                                                                                                        |

Dates are written as wall time in `timeZone`; invalid dates become empty cells. `'iso'` is read as a date by Excel and LibreOffice in every locale; `'locale'` matches what users type but only in that locale.

Leading zeros (`007`, ZIP codes, phone numbers) are lost when a spreadsheet opens any CSV: keeping them needs a `="007"` formula, which is exactly what the injection guard prevents. Export such data as XLSX (`frontstash/xlsx`) instead.

```ts
parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts?: ParseOptions): ParseResult<Record<string, string>>
parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts: ParseOptions & { header: false }): ParseResult<string[]>
```

| Option      | Default  | Meaning                                                                             |
| ----------- | -------- | ----------------------------------------------------------------------------------- |
| `header`    | `true`   | the first record names the columns and rows are objects; `false` gives `string[][]` |
| `delimiter` | `'auto'` | `','`, `';'`, `'\t'`, `'\|'`, or `'auto'` (detected, see above)                     |
| `encoding`  | `'auto'` | byte input only: any `TextDecoder` label; an unknown label throws its `RangeError`  |

Records end at `\r\n`, `\n` or a lone `\r`. A quote inside an unquoted cell is literal, text after a closing quote is appended to the cell, an unterminated quote runs to the end of input, and a duplicate header's last column wins. A leading BOM is removed, also from strings. Input other than a string or bytes throws a `TypeError`. For a `File`, pass `await file.arrayBuffer()`.

### `frontstash/download`

```ts
downloadFile(data: string | Blob | ArrayBuffer | Uint8Array, filename: string, opts?: { mime?: string }): void
downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void // space defaults to 2
downloadCSV<R extends object>(rows: Iterable<R>, filename: string, opts?: CsvOptions<R>): void
downloadURL(url: string, filename?: string): void // same-origin, data: and blob: URLs
sanitizeFilename(name: string, opts?: { replacement?: string; maxLength?: number }): string

interface ZipEntry { name: string; data: string | Blob | ArrayBuffer | ArrayBufferView; lastModified?: Date | number }
interface ZipOptions { compress?: boolean; signal?: AbortSignal } // compress defaults to true
toZip(files: Iterable<ZipEntry | File>, opts?: ZipOptions): Promise<Blob> // application/zip
downloadZip(files: Iterable<ZipEntry | File>, filename: string, opts?: ZipOptions): Promise<void>
saveStream(
  stream: ReadableStream<Uint8Array | string>,
  filename: string,
  opts?: { mime?: string; signal?: AbortSignal; fallback?: 'memory' | 'none' }, // fallback defaults to 'memory'
): Promise<'saved' | 'downloaded' | 'cancelled' | 'unsupported'>
copyToClipboard(data: string | Blob): Promise<boolean> // see "Copy to clipboard"
```

Entry times are `lastModified`, else `File.lastModified`, else now, stored as local MS-DOS time clamped to 1980–2107.

`sanitizeFilename` replaces characters Windows forbids (`<>:"/\|?*` and control characters, with `_` by default), escapes reserved device names (`CON`, `NUL`, `COM1`…), drops trailing dots and spaces, normalizes unicode to NFC and limits the length to 255 while keeping the extension. It returns `'download'` if nothing usable is left.

### `frontstash/xlsx`

```ts
toXLSX<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: XlsxOptions<R>): Promise<Blob>
downloadXLSX<R extends object>(rows: Iterable<R> | AsyncIterable<R>, filename: string, opts?: XlsxOptions<R>): Promise<void>
```

| Option      | Default               | Meaning                                                                                  |
| ----------- | --------------------- | ---------------------------------------------------------------------------------------- |
| `columns`   | keys of the first row | the CSV `{ key?, header, value?(row), format?(v), type? }[]`, in order                   |
| `header`    | `true`                | write the header row                                                                     |
| `sheetName` | `'Sheet1'`            | `[]:*?/\` and an edge `'` become `_`, cut to 31 characters                               |
| `timeZone`  | the runtime's zone    | IANA zone for the wall time of dates; an unknown zone rejects with a `RangeError`        |
| `compress`  | `true`                | deflate the parts with `CompressionStream` when available                                |
| `signal`    | none                  | aborting rejects with `signal.reason`; checked before the first row and every 1 000 rows |

The Blob has the type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. Dates are whole seconds of wall time; `'date'` columns are whole days. On the server `downloadXLSX` is a no-op with a dev warning and does not read `rows`.

## SSR (Next.js, Nuxt)

Every subpath is safe to import and call on the server: stores fall back to memory, `download*` calls do nothing and `copyToClipboard` resolves `false`. Read stored values in the browser after hydration so the server and the first client render agree. [`examples/`](https://github.com/nightlightmare/frontstash/tree/main/examples) has minimal Next.js (app router) and Nuxt apps showing this; CI builds both and checks their server-rendered HTML.

```tsx
'use client'
const store = createStore<{ theme: 'light' | 'dark' }>({ namespace: 'app' })

export function Theme() {
  const theme = useSyncExternalStore(
    (cb) => store.subscribe('theme', cb),
    () => store.get('theme', 'light'),
    () => 'light', // server snapshot
  )
  // ...
}
```

### Cookies for SSR

The server cannot read `localStorage`. For the few values it needs while rendering (theme, locale,
a dismissed banner), store them in cookies with `cookieStorage()`: the browser writes them, every
request carries them, and the server reads the same typed values through a read-only snapshot of the
`Cookie` header.

```ts
// prefs.ts: shared by the client and the server
import { cookieStorage, createStore } from 'frontstash/storage'

type Prefs = { theme: 'light' | 'dark' }

// No `cookie`: reads and writes `document.cookie` (and is an empty snapshot on the server).
export const prefs = (cookie?: string) =>
  createStore<Prefs>({ namespace: 'prefs', backend: cookieStorage({ cookie }) })
```

```tsx
// app/layout.tsx (Next.js app router, server component)
import { cookies } from 'next/headers'
import { prefs } from './prefs'

export default async function Layout({ children }: { children: React.ReactNode }) {
  const theme = prefs((await cookies()).toString()).get('theme', 'light')
  return (
    <html lang="en" data-theme={theme}>
      <body>{children}</body>
    </html>
  )
}
```

```ts
// in the browser
prefs().set('theme', 'dark', { ttl: '30d' })
```

| Option     | Default               | Meaning                                                                 |
| ---------- | --------------------- | ----------------------------------------------------------------------- |
| `cookie`   | none                  | a `Cookie` header: makes the storage a read-only snapshot (server side) |
| `maxAge`   | `34560000` (400 days) | cookie lifetime in seconds; keep it ≥ your longest TTL                  |
| `path`     | `'/'`                 | cookie `Path`                                                           |
| `domain`   | none                  | cookie `Domain`                                                         |
| `sameSite` | `'lax'`               | `'lax'`, `'strict'` or `'none'` (`'none'` needs `secure`)               |
| `secure`   | `true` on `https:`    | cookie `Secure`                                                         |

- **4 KB per cookie.** Each key is one cookie; names and values are `encodeURIComponent`ed, so the JSON envelope grows (`{"` becomes `%7B%22`) and roughly 1.5 KB of JSON is a safe size. Browsers drop a larger cookie silently; the store reads it back, so `set` returns `false` with `onError(quota)` after evicting expired entries, as with a full `localStorage`.
- **Sent with every request** to the cookie's path and domain: keep values small and few.
- **No secrets.** Cookies written from scripts cannot be `HttpOnly`, so any script on the page can read them.
- **`maxAge` ≥ the longest TTL.** The TTL lives in the envelope and the cookie's own expiry is `maxAge`; a cookie that expires earlier is simply gone. Browsers cap it at about 400 days.
- **On the server** the snapshot only reads: `set` returns `false` with `onError(unavailable)`, and `remove`/`clear` do nothing (setting `Set-Cookie` is up to your framework). Without `cookie` and without `document` it is empty.
- **Change events:** cookies have none, so `subscribe` only sees writes made in this tab.

## Size

| Import                                         | min+gzip  |
| ---------------------------------------------- | --------- |
| `frontstash/storage` (`createStore`)           | < 2.2 kB  |
| `frontstash/storage` (`createAsyncStore`)      | < 3.35 kB |
| `frontstash/storage` (`cookieStorage`)         | < 0.5 kB  |
| `frontstash/csv` (writer)                      | < 1.2 kB  |
| `frontstash/csv` (`parseCSV`)                  | < 1.0 kB  |
| `frontstash/download` (without `downloadCSV`)  | < 0.6 kB  |
| `frontstash/download` (`downloadZip`, `toZip`) | < 1.55 kB |
| `frontstash/download` (`saveStream`)           | < 0.9 kB  |
| `frontstash/download` (`copyToClipboard`)      | < 0.47 kB |
| `frontstash/xlsx` (`toXLSX`)                   | < 2.75 kB |

## More from nightlightmare

- [llmmend](https://github.com/nightlightmare/llmmend): repair JSON and parse streams from any LLM provider (TypeScript and Python)
- [promisepilot](https://github.com/nightlightmare/promisepilot): retry, limiter, debounce, circuit breaker and fetch, AbortSignal-first, zero dependencies
- [russkit](https://github.com/nightlightmare/russkit): Russian requisites, amounts in words, plurals, phones and name declension (TypeScript and Python)

## License

MIT © nightlightmare
