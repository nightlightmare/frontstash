# frontstash

> Typed browser storage with TTL, migrations and safe fallbacks, plus Excel-friendly CSV export and one-line file downloads. Zero dependencies, SSR-safe.

## 1. Name and uniqueness

- **npm:** `frontstash` is available (checked 23.10.2026), `front-stash` is available too.
- **PyPI:** not needed, the package is browser-only.
- Meaning of the name: *stash* means "to tuck away". The package keeps data on the frontend and hands it to the user as a file.

### Why storage, CSV and downloads are combined

All three modules work with data on the browser side and solve one task: keeping data, either locally or as a file on the user's machine. They share requirements: SSR safety (no access to `window` on import), handling of browser restrictions and a common serialization layer. The modules are imported separately (`frontstash/storage`, `frontstash/csv`, `frontstash/download`).

## 2. Publishing descriptions

**npm `description`:**
`Typed localStorage with TTL, migrations & safe fallbacks + Excel-friendly CSV export + file downloads. Zero deps, SSR-safe.`

**GitHub About:**
`🗄️ Store it, export it, download it: typed browser storage with TTL & migrations, CSV and XLSX that open correctly in Excel, one-line downloads.`

**Keywords:** `localstorage`, `sessionstorage`, `storage`, `ttl`, `typed`, `csv`, `excel`, `export`, `download`, `blob`, `bom`, `csv-injection`, `ssr`.

## 3. Full package description

### Problem

**Storage.** `localStorage.setItem` throws in private mode of old Safari versions, when the quota is exceeded and in iframes with blocked cookies. `JSON.parse` fails on corrupted data. Everyone writes TTL, data format versions and cross-tab sync on their own. On the server (Next.js, Nuxt), touching `localStorage` at module import breaks SSR.

**CSV.** A file built with `rows.map(r => r.join(','))` opens as a single column in Russian-language Excel (Excel with a Russian locale expects `;`), Cyrillic turns into mojibake without a BOM, and values with commas, quotes and line breaks break the structure. On top of that, Excel executes cells starting with `=`, `+`, `-`, `@` as formulas: this is the CSV injection vulnerability that almost nobody remembers.

**Downloads.** The `URL.createObjectURL` → `<a download>` → `click` → `revokeObjectURL` code is copied from project to project, often without `revoke` (a memory leak) or with `revoke` too early (Safari and Firefox cancel the download).

### Solution

- `frontstash/storage`: typed storage with a namespace, TTL, versions and migrations, a safe in-memory fallback, quota handling and change subscriptions (including other tabs).
- `frontstash/csv`: an RFC 4180 compliant CSV generator with an Excel compatibility mode (BOM, automatic delimiter choice by locale), CSV injection protection and streaming generation for large volumes.
- `frontstash/download`: downloads of strings, Blobs, JSON and CSV with one function, with proper resource cleanup.

## 4. API

### 4.1 `frontstash/storage`

```ts
type Backend = 'local' | 'session' | 'memory' | StorageLike;
interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key(i: number): string | null; readonly length: number }

interface StoreOptions<S extends Record<string, unknown>> {
  namespace: string;                       // key prefix: "ns:key"
  backend?: Backend;                       // default 'local'
  fallback?: 'memory' | 'none';            // if the backend is unavailable; default 'memory'
  version?: number;                        // current data format version
  migrate?: (old: unknown, fromVersion: number) => Partial<S> | undefined;
  serialize?: (v: unknown) => string;      // by default JSON with Date, Map, Set, BigInt
  deserialize?: (s: string) => unknown;
  onQuotaExceeded?: 'evict-expired' | 'evict-lru' | 'throw'; // default 'evict-expired'; if space is still short, set returns false and calls onError, only 'throw' throws
  onError?: (err: StashError) => void;     // corrupted data, quota, unavailability
}

interface Store<S extends Record<string, unknown>> {
  get<K extends keyof S>(key: K): S[K] | undefined;
  get<K extends keyof S>(key: K, fallback: S[K]): S[K];
  set<K extends keyof S>(key: K, value: S[K], opts?: { ttl?: number | `${number}${'s' | 'm' | 'h' | 'd'}` }): boolean;
  update<K extends keyof S>(key: K, fn: (prev: S[K] | undefined) => S[K], opts?: { ttl?: number }): boolean;
  remove(key: keyof S): void;
  has(key: keyof S): boolean;
  keys(): (keyof S)[];
  clear(): void;                           // removes only this namespace's keys
  purgeExpired(): number;
  subscribe<K extends keyof S>(key: K, cb: (value: S[K] | undefined, source: 'local' | 'other-tab') => void): () => void;
  readonly backend: 'local' | 'session' | 'memory' | 'custom'; // the one actually in use
}

function createStore<S extends Record<string, unknown>>(opts: StoreOptions<S>): Store<S>;
function isStorageAvailable(kind: 'local' | 'session'): boolean;
```

#### Stage 2 additions (ADRs 16–19)

```ts
// Vendored from the Standard Schema spec (version 1), exported as a type only.
interface StandardSchemaV1<Input = unknown, Output = Input> { readonly '~standard': { version: 1; vendor: string; validate(value: unknown): Result<Output> | Promise<Result<Output>>; types?: { input: Input; output: Output } } }

interface StoreOptions<S> {
  // …everything above, plus:
  schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }; // validated on read; failure = corrupt
}

interface AsyncStoreOptions<S extends Record<string, unknown>>
  extends Omit<StoreOptions<S>, 'backend' | 'schema'> {
  backend?: 'indexeddb' | 'memory';        // default 'indexeddb'
  database?: string;                       // IndexedDB database name; default 'frontstash'
  schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }; // sync or async validators
  compress?: boolean | { minSize?: number }; // deflate-raw for values ≥ minSize bytes (default 1024)
  encrypt?: { key: CryptoKey | (() => CryptoKey | Promise<CryptoKey>) }; // AES-GCM
}

interface AsyncStore<S extends Record<string, unknown>> {
  get<K extends keyof S>(key: K): Promise<S[K] | undefined>;
  get<K extends keyof S>(key: K, fallback: S[K]): Promise<S[K]>;
  set<K extends keyof S>(key: K, value: S[K], opts?: { ttl?: Ttl }): Promise<boolean>;
  update<K extends keyof S>(key: K, fn: (prev: S[K] | undefined) => S[K], opts?: { ttl?: Ttl }): Promise<boolean>;
  remove(key: keyof S): Promise<void>;
  has(key: keyof S): Promise<boolean>;
  keys(): Promise<(keyof S)[]>;
  clear(): Promise<void>;
  purgeExpired(): Promise<number>;
  subscribe<K extends keyof S>(key: K, cb: (value: S[K] | undefined, source: 'local' | 'other-tab') => void): () => void;
  readonly backend: Promise<'indexeddb' | 'memory'>;
}

function createAsyncStore<S extends Record<string, unknown>>(opts: AsyncStoreOptions<S>): AsyncStore<S>;

interface CookieOptions {
  cookie?: string;                         // a Cookie header: read-only snapshot (server)
  maxAge?: number;                         // seconds; default 34560000 (400 days)
  path?: string;                           // default '/'
  domain?: string;
  sameSite?: 'lax' | 'strict' | 'none';    // default 'lax'
  secure?: boolean;                        // default: location.protocol === 'https:'
}
function cookieStorage(opts?: CookieOptions): StorageLike;
```

- **Schema validation (ADR 16).** Every read path validates the value of a key that has a schema,
  after expiry and migration. A failure is `StashError('corrupt')` with `cause` = the issues; the
  entry reads as missing and stays in place. The schema's output value is returned, never written
  back. Writes are not validated. A Promise from `validate` in `createStore` throws a `TypeError`;
  `createAsyncStore` awaits it. With no type argument, `S` is inferred from `schema`.
- **Async store (ADR 17).** One IndexedDB database (`database`, version 1) with one object store
  `kv` keyed by `"namespace:key"`; values are envelopes stored as structured clones, so `Blob`,
  `File`, `ArrayBuffer`, `Date`, `Map`, `Set` and `BigInt` are kept natively. A value that cannot
  be cloned rejects `set` with the `DataCloneError`. `update` runs under a Web Lock
  (`frontstash:<database>:<ns:key>`), or a per-key in-tab queue without `navigator.locks`; `fn` is
  synchronous. Unavailable IndexedDB (missing, error, open blocked > 3 s) → `onError('unavailable')`
  and a memory fallback of `structuredClone`d envelopes. Other tabs are notified through
  `BroadcastChannel('frontstash:<database>')` (posted through the tab's own receiving channel when
  one is open, so a tab never hears its own writes as `'other-tab'`). TTL, versions, migrations, quota policies and
  `subscribe` semantics match `createStore`. `backend` is a Promise because the database is
  opened lazily.
- **Codecs (ADR 18).** With `compress` or `encrypt`, `d` becomes `Uint8Array`:
  `serialize` → UTF-8 → `deflate-raw` (if ≥ `minSize` and `CompressionStream` exists) → AES-GCM
  (random 96-bit IV, additional data `"namespace:key"`, stored as IV ‖ ciphertext). The envelope
  gets `c` flags (`1` compressed, `2` encrypted); `v`, `e`, `a` stay in clear. Without
  `crypto.subtle` an encrypting store fails closed (`set` → `false`, `onError('unavailable')`). A
  wrong key or tampered data is `corrupt`. Records are decoded by their own flags, so plaintext
  records stay readable after encryption is enabled. A top-level `Blob`/`ArrayBuffer`/typed array
  under a codec rejects with a `TypeError`. Codec records always have `c` (`0` when stored
  uncompressed); `serialize`/`deserialize` apply to the value, not the envelope, and only to codec
  records. `CompressionStream` without `'deflate-raw'` counts as missing. A key provider that rejects is
  `unavailable` (the operation fails softly, the next call retries); `v`, `e`, `a` stay in clear,
  so expiry and LRU work without the key.
- **Cookies (ADR 19).** `cookieStorage()` is a `StorageLike` over `document.cookie`; with
  `cookie` it is a read-only snapshot of a request's `Cookie` header, so the server reads what the
  browser wrote through the same store. Names and values are `encodeURIComponent`ed; a write the
  browser drops (over ~4 KB) is thrown as `QuotaExceededError` so quota handling applies; writes to
  a snapshot fail with `unavailable`, while removals from it are no-ops (the store removes expired
  entries while reading). Only the local bus notifies (cookies have no events).

Record format: `{"v":1,"e":1735689600000,"d":<value>}`, where `v` holds the version, `e` the expiry time (optional), `d` the data. Compact and extensible.

### 4.2 `frontstash/csv`

```ts
interface Column<R> {
  key?: keyof R;
  header: string;
  value?: (row: R) => unknown;             // computed value
  format?: (v: unknown) => string;         // e.g. formatting dates and numbers
}

interface CsvOptions<R> {
  columns?: Column<R>[];                   // default: keys of the first row
  delimiter?: ',' | ';' | '\t' | 'auto';   // 'auto': ';' for locales with a decimal comma (ru, de, fr…), otherwise ','
  eol?: '\r\n' | '\n';                     // default '\r\n' (RFC 4180)
  bom?: boolean;                           // default true (Excel needs it for UTF-8)
  header?: boolean;                        // default true
  quote?: 'auto' | 'all';                  // default 'auto'
  injectionGuard?: boolean;                // default true: ' prefix for =,+,-,@,\t,\r
  locale?: string;                         // for 'auto' and number formatting; default navigator.language or 'en'
  decimalSeparator?: 'auto' | '.' | ',';   // for numbers; 'auto' by locale
}

function toCSV<R extends object>(rows: Iterable<R>, opts?: CsvOptions<R>): string;
function toCSVStream<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: CsvOptions<R>): ReadableStream<string>;
function escapeCsvCell(value: unknown, opts?: Pick<CsvOptions<unknown>, 'delimiter' | 'injectionGuard' | 'quote'>): string;
```

#### Stage 2 additions (ADRs 20–21)

```ts
interface Column<R> {
  // …as above, plus:
  type?: 'number' | 'date' | 'datetime';   // ignored when `format` is given
}
interface CsvOptions<R> {
  // …as above, plus:
  dateFormat?: 'iso' | 'locale';           // for 'date'/'datetime' columns; default 'iso'
  timeZone?: string;                       // IANA zone for dates; default the runtime's
}

interface ParseOptions {
  header?: boolean;                        // default true: first record is the header, rows are objects
  delimiter?: ',' | ';' | '\t' | '|' | 'auto'; // default 'auto'
  encoding?: 'auto' | string;              // any TextDecoder label; default 'auto' (byte input only)
}
interface ParseResult<Row> {
  rows: Row[];
  headers: string[] | undefined;           // undefined with header: false
  delimiter: ',' | ';' | '\t' | '|';
  encoding: string | null;                 // the label used; null for string input
}
function parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts?: ParseOptions & { header?: true }): ParseResult<Record<string, string>>;
function parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts: ParseOptions & { header: false }): ParseResult<string[]>;
```

- **Typed columns (ADR 21).** `'number'`: numbers and bigints as before; a non-blank string with a
  finite `Number()` is written as that number (locale decimal separator, no injection guard);
  anything else as text. `'date'` / `'datetime'`: a `Date`, epoch milliseconds or a string `Date`
  can parse, as wall time in `timeZone`. `dateFormat: 'iso'` writes `YYYY-MM-DD` /
  `YYYY-MM-DD HH:mm:ss` (read as dates by Excel and LibreOffice in every locale); `'locale'` writes
  the numeric short date of `Intl.DateTimeFormat(locale)` (plus ` HH:mm:ss`, 24 h). Invalid dates →
  empty cell; years before 1000 are not zero-padded; an unknown `timeZone` throws a `RangeError`.
  Untyped `Date` cells keep `toISOString()`.
- **Delimiter detection (ADR 20).** For `,` `;` `\t` `|`, count occurrences outside quotes per
  record over the first 10 records (at most 64 KiB). The candidate with a non-zero count equal on
  the most records wins; ties → higher count → order `;` `,` `\t` `|`. No candidate → `,`.
- **Encoding detection.** Byte input only: a BOM (UTF-8, UTF-16LE, UTF-16BE) decides; otherwise
  strict UTF-8 (`fatal: true`); if invalid, `windows-1251` when bytes `0xC0–0xFF` make up at least
  30% of letter bytes (`A–Z`, `a–z`, `0xC0–0xFF`), else `windows-1252`. An unknown label throws the
  `TextDecoder` `RangeError`. A leading BOM is stripped from string input too.
- **Parsing.** RFC 4180 quotes; records end at `\r\n`, `\n` or `\r`; a quote inside an unquoted
  field is literal; an unterminated quote runs to the end of input; text after a closing quote is
  appended to the cell; empty lines are skipped; cells are not trimmed or converted; the injection
  guard's `'` is kept. Objects: missing cells `''`, extra cells ignored, duplicate headers: the last
  column wins. Never throws on content; other input types throw a `TypeError`.

### 4.3 `frontstash/download`

```ts
function downloadFile(data: string | Blob | ArrayBuffer | Uint8Array, filename: string, opts?: { mime?: string }): void;
function downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void;
function downloadCSV<R extends object>(rows: Iterable<R>, filename: string, opts?: CsvOptions<R>): void;
function downloadURL(url: string, filename?: string): void;  // for same-origin and data:/blob: URLs
function sanitizeFilename(name: string, opts?: { replacement?: string; maxLength?: number }): string;
```

#### Stage 2 additions (ADR 23)

```ts
interface ZipEntry { name: string; data: string | Blob | ArrayBuffer | ArrayBufferView; lastModified?: Date | number }
interface ZipOptions { compress?: boolean; signal?: AbortSignal } // compress default true

function toZip(files: Iterable<ZipEntry | File>, opts?: ZipOptions): Promise<Blob>;
function downloadZip(files: Iterable<ZipEntry | File>, filename: string, opts?: ZipOptions): Promise<void>;
function saveStream(
  stream: ReadableStream<Uint8Array | string>,
  filename: string,
  opts?: { mime?: string; signal?: AbortSignal; fallback?: 'memory' | 'none' }, // fallback default 'memory'
): Promise<'saved' | 'downloaded' | 'cancelled' | 'unsupported'>;
function copyToClipboard(data: string | Blob): Promise<boolean>;
```

- **ZIP.** Entry names are split on `/` and `\`, empty, `.` and `..` segments are dropped, each
  segment goes through `sanitizeFilename`, and a repeated path gets ` (2)`, ` (3)`… before the
  extension. Names are UTF-8 (flag bit 11). Each entry is deflated (`deflate-raw` through
  `CompressionStream`) when `compress` is on, the API exists and the result is smaller; otherwise
  stored. Times: `lastModified`, else `File.lastModified`, else now, as MS-DOS local time clamped to
  1980–2107. No ZIP64: more than 65 535 entries or 4 GiB → `RangeError`. Strings are UTF-8.
  `downloadZip` saves `application/zip` through `downloadFile`.
- **Streaming save (ADR 26).** `showSaveFilePicker` (Chromium only) is called before any
  `await`, with the sanitized name and `types` built from `mime` (parameters dropped) and the
  extension (`[]` when either is missing or the picker would reject it); the stream (strings UTF-8
  encoded) is piped into `createWritable()` → `'saved'`. A dismissed picker (`AbortError`) cancels
  the stream → `'cancelled'`. A missing API, `SecurityError` or `TypeError` from the picker falls
  back: `'memory'` collects the stream into a Blob and downloads it like `downloadFile` →
  `'downloaded'`; `'none'` cancels the stream → `'unsupported'`. A write error or a failing source
  aborts the writable (no partial file), cancels the source and rejects; other picker or
  `createWritable` errors cancel the source and reject.
- **Clipboard.** A string goes to `navigator.clipboard.writeText`; when the API is missing it is
  copied synchronously with `execCommand('copy')` from a temporary read-only off-screen
  `<textarea>` (selection and focus restored); when `writeText` rejects, the same fallback is tried
  once. A Blob goes to `navigator.clipboard.write` as a `ClipboardItem` of its type (`text/plain`
  when empty), with no fallback. Resolves `true` on success, `false` otherwise; never rejects.
- **Signals.** An aborted `signal` rejects with `signal.reason` before any side effect; a later
  abort cancels the source stream, aborts the writable, and never starts a download.
- **Server.** `downloadZip`, `saveStream` (`'unsupported'`, the stream is cancelled as with
  `fallback: 'none'`) and `copyToClipboard` (`false`) are no-ops with the dev warning; `toZip` works in any runtime.

### 4.4 `frontstash/xlsx` (stage 2, ADR 22)

```ts
interface XlsxOptions<R> {
  columns?: Column<R>[];                   // the CSV Column, including `type`; default: keys of the first row
  header?: boolean;                        // default true
  sheetName?: string;                      // default 'Sheet1'; []:*?/\ replaced with _, cut to 31 chars
  timeZone?: string;                       // wall time of dates; default the runtime's
  compress?: boolean;                      // default true (deflate-raw when available)
  signal?: AbortSignal;
}
function toXLSX<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: XlsxOptions<R>): Promise<Blob>;
function downloadXLSX<R extends object>(rows: Iterable<R> | AsyncIterable<R>, filename: string, opts?: XlsxOptions<R>): Promise<void>;
```

- Parts: `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`,
  `xl/styles.xml`, `xl/worksheets/sheet1.xml`; one sheet, no styles beyond two date formats.
- Cells: strings inline (`t="inlineStr"`; never formulas, so no injection guard); finite numbers
  and safe bigints as numbers (other bigints as strings); booleans `t="b"`; `Date` values and
  `'date'`/`'datetime'` columns as 1900-system serial numbers of the wall time in `timeZone`
  (whole seconds, as the CSV writes them; whole days for `'date'`; one less before 1900-03-01,
  following Excel's 29 February 1900), styled with built-in formats 14 and 22 (shown in the
  reader's locale); dates before 1900-01-01 or after 9999-12-31 as text `YYYY-MM-DD[ HH:mm:ss]`;
  invalid dates in typed columns → no cell; `'number'` columns coerce numeric strings; objects as
  JSON text; `null`, `undefined`, `''`, `NaN`, `±Infinity` → no cell. `format` output is a string
  cell. Rows without cells are left out (row numbers are kept).
- XML: `&<>"` and CR escaped (as character references), characters XML 1.0 forbids dropped,
  literal `_xHHHH_` written as `_x005F_xHHHH_`, `xml:space="preserve"` when a string has edge
  spaces or line breaks. Sheet name: forbidden characters dropped, cut to 31 characters, then
  `[]:*?/\` and an edge `'` replaced with `_`; empty → `'Sheet1'`.
- Limits: more than 1 048 576 rows (header included), 16 384 columns or 32 767 characters in a cell
  (after dropping forbidden characters) → `RangeError`.
- `signal` is checked before the first row, every 1 000 sheet rows and in the ZIP writer; an abort
  rejects with `signal.reason` and `downloadXLSX` starts no download. Implementation notes: ADR 22.
- MIME `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. Not re-exported from
  the root entry.

## 5. Architecture

```
frontstash/
├─ src/
│  ├─ shared/
│  │  ├─ env.ts            # isBrowser, lazy window/document getters (SSR-safe)
│  │  ├─ serialize.ts      # JSON with types: Date, Map, Set, BigInt, undefined in objects
│  │  ├─ errors.ts         # StashError with codes: unavailable | quota | corrupt | migration_failed
│  │  └─ zip.ts            # internal ZIP writer + CRC-32, shared by download and xlsx (stage 2)
│  ├─ storage/
│  │  ├─ probe.ts          # availability check (test write/remove), cached result
│  │  ├─ memory.ts         # MemoryStorage compatible with StorageLike
│  │  ├─ envelope.ts       # { v, e, d } wrapping, TTL check
│  │  ├─ evict.ts          # space eviction strategies
│  │  ├─ events.ts         # 'storage' listener + local bus for the current tab
│  │  ├─ store.ts
│  │  ├─ standard-schema.ts # vendored StandardSchemaV1 type (stage 2)
│  │  ├─ idb.ts            # minimal IndexedDB wrapper: open, cached connection, get/put/delete/scan (stage 2)
│  │  ├─ codec.ts          # compress + encrypt pipeline for the async store (stage 2)
│  │  ├─ async-store.ts    # createAsyncStore (stage 2)
│  │  └─ cookie.ts         # cookieStorage (stage 2)
│  ├─ csv/
│  │  ├─ escape.ts
│  │  ├─ locale.ts         # delimiter choice via Intl.NumberFormat(locale).formatToParts
│  │  ├─ csv.ts
│  │  ├─ stream.ts
│  │  ├─ dates.ts          # typed date rendering via Intl (stage 2)
│  │  └─ parse.ts          # parseCSV, delimiter and encoding detection (stage 2)
│  ├─ download/
│  │  ├─ download.ts
│  │  ├─ filename.ts
│  │  ├─ zip.ts            # toZip, downloadZip (stage 2)
│  │  ├─ save.ts           # saveStream (stage 2)
│  │  └─ clipboard.ts      # copyToClipboard (stage 2)
│  └─ xlsx/                # toXLSX, downloadXLSX (stage 2)
└─ package.json            # exports: ".", "./storage", "./csv", "./download", "./xlsx"; sideEffects: false
```

**Key decisions:**

- **SSR safety.** No module touches `window`, `document` or `localStorage` on import. Access is lazy, at the first call. On the server, `createStore` with `fallback: 'memory'` works in memory, and `download*` is a no-op with a warning in dev mode.
- **Availability check** is done with a test write. The mere presence of `window.localStorage` guarantees nothing: in private mode of old Safari versions the object exists, but `setItem` throws.
- **Tab sync.** The `storage` event does not fire in the same tab, so an internal bus is used for the current tab. As a result, `subscribe` fires the same way for both sources, with a `source` flag.
- **CSV delimiter choice:** if the locale's decimal separator is a comma, `;` is used. This is how Excel behaves, and it is detected via `Intl` without locale tables.
- **CSV injection protection** follows the OWASP recommendation: a `'` prefix for values starting with dangerous characters. Numbers (type `number`) are not escaped, so negative numbers stay numbers.
- **Downloads:** `revokeObjectURL` is called via `setTimeout(…, 0)` after `click`, and for Safari with a ~1 s delay. The `<a>` element is added to the DOM, otherwise Firefox does not download.
- **Size budget:** storage ≤ 2.2 kB (2 kB before v0.3, see ADR 13), csv ≤ 1.2 kB, download ≤ 0.6 kB min+gzip. A module budget applies to its typical import (e.g. download without `downloadCSV`, which pulls in the CSV writer); the full subpath and the root entry have their own limits in `size-limit`. Stage 2 keeps those and adds typical-import budgets for new headline functions: `{ createAsyncStore }` ≤ 3.35 kB with compression and encryption (2.8 kB before them, ADR 18), `{ cookieStorage }` ≤ 0.5 kB, `{ parseCSV }` ≤ 1.0 kB, `{ downloadZip, toZip }` ≤ 1.55 kB (ADR 25), `{ saveStream }` ≤ 0.9 kB (ADR 26), `{ copyToClipboard }` ≤ 0.47 kB (0.4 kB before ADR 23's amendment), `{ toXLSX }` ≤ 2.75 kB (ADR 27). `schema` must fit the 2.2 kB `createStore` budget (ADR 16).
- **Stage 2 general rules** (design log `docs/design/stage-2.md`): additive changes only; no new `StashError` codes; programmer errors throw, environment failures never do; long-running or user-waiting operations take `opts.signal`; listeners and channels live only while subscribed; nothing is polyfilled, missing APIs take the documented fallback; the root entry re-exports everything except `frontstash/xlsx`.

## 6. Test plan

### 6.1 Unit (Vitest + happy-dom)

- **storage:**
  - get/set/remove/has/keys/clear;
  - `clear` does not touch other namespaces or unprefixed keys;
  - TTL: an entry expires; `get` after expiry returns the fallback and removes the entry; `purgeExpired` returns the number removed; string TTLs (`'15m'`, `'7d'`);
  - migrations: old version → `migrate` is called once, the result is saved with the new version; `migrate` returned `undefined` → the entry is removed; an exception in `migrate` → `onError(migration_failed)`, the app does not crash;
  - corrupted data (invalid JSON, a foreign format without an envelope) → `onError(corrupt)`, `get` returns the fallback;
  - serialization: Date, Map, Set, BigInt survive the set → get round trip without loss;
  - quota: a `setItem` mock throwing `QuotaExceededError` (including the `code 22` variant and `name 'NS_ERROR_DOM_QUOTA_REACHED'` for old Firefox) → expired entries are evicted first, then LRU (if enabled), otherwise `set` returns `false`;
  - unavailability: `localStorage` throws on property access (SecurityError in a sandboxed iframe) → fallback to memory, `store.backend === 'memory'`;
  - subscribe: local changes, a synthetic `storage` event from "another tab", unsubscribe.
- **csv:**
  - escaping: commas, semicolons, quotes, `\n`, `\r\n`, leading and trailing spaces, empty strings, `null` and `undefined`;
  - injection guard for each dangerous character; numbers are not affected;
  - `delimiter: 'auto'` for `ru-RU`, `de-DE`, `en-US`, `en-GB`;
  - BOM present or absent;
  - columns with `value` and `format`; column order;
  - stream: `toCSVStream` output is identical to `toCSV`.
- **download:** checked with spies: an `<a>` is created with the correct `download` and `href`, `click` is called, `revokeObjectURL` is called after the click, the element is removed; `sanitizeFilename` for Windows-forbidden characters, reserved names (`CON`, `NUL`), length and unicode.

- **stage 2:**
  - schema: valid, invalid (corrupt with issues as `cause`), output transforms, async schema in `createStore` throws, migrated records validated, type inference (`expectTypeOf`);
  - async store (`fake-indexeddb`): the `createStore` suite ported to promises, Blob/Date/Map values, `update` serialization under concurrent calls, memory fallback, cross-tab via a mocked `BroadcastChannel`, connection loss and retry;
  - codecs: compression threshold, missing `CompressionStream`, encryption round trip, wrong key → corrupt, AAD prevents swapping records, fail closed without `crypto.subtle`, mixed-flag records;
  - cookies: encoding, size overflow → quota path, snapshot read-only, server read of a browser-written envelope;
  - parseCSV: each detection rule, every quoting edge case, lone `\r`, BOMs, windows-1251 and windows-1252 samples, header modes;
  - typed columns: numbers, numeric strings, dates in `iso` and `locale` for ru/en/de, time zones, invalid dates;
  - xlsx and zip: part list, XML escaping, limits, names, duplicates, timestamps, stored vs deflated;
  - saveStream and clipboard with mocked APIs: every result value, abort before and during, fallback paths.

### 6.2 Property-based

- For any strings with any characters, `parseCSV(toCSV(rows, { injectionGuard: false }))` returns the original `rows`, for every delimiter, `eol` and `bom` setting. The reference parser `papaparse` (dev dependency only) agrees with `parseCSV` on arbitrary input in strict-valid CSV.
- For any Cyrillic text, its windows-1251 bytes are detected as windows-1251 and decode to the original; any valid UTF-8 is detected as UTF-8.
- For any entries, `toZip` output unzips (Node `zlib` + a test-side reader) to the same names and bytes, and its CRC-32 equals `zlib.crc32`.
- For any rows of strings, numbers, booleans and dates, `toXLSX` read back with SheetJS gives the same values.
- For any values the codec supports, encode → decode is the identity.
- For any values supported by the serializer, the set → get round trip preserves the value.

### 6.3 Real browsers (Playwright: Chromium, Firefox, WebKit)

- Real download: the Playwright `download` event, checking the file name and the content byte for byte (including the BOM).
- Sync of two tabs via a real `storage` event.
- Quota overflow with real data (~5–10 MB) and a check of the eviction strategy.
- WebKit in an ephemeral context as an approximation of private mode.
- Stage 2: the async store with real IndexedDB (Blob values, persistence across reloads, two-tab sync through `BroadcastChannel`, encryption with a real `CryptoKey`); `copyToClipboard` (Chromium with clipboard permissions; `execCommand` path in Firefox/WebKit); `saveStream` and `downloadZip`/`downloadXLSX` through the fallback download path, checked byte for byte; `cookieStorage` with real cookies.

### 6.4 Excel compatibility (automated approximation)

- In CI, LibreOffice headless converts the generated CSV to XLSX with filter options mimicking the Russian locale. The XLSX is then read with SheetJS, checking the column count, Cyrillic and that cells with `=SUM(...)` stayed text.
- Manual checklist before major releases: Excel 365 Windows (RU and EN locale), Excel for Mac, Numbers, Google Sheets (import).
- Stage 2: typed `date`/`datetime` columns must come back as dates in both locale runs; the fixture is also exported with `toXLSX` and converted by LibreOffice (XLSX → CSV and back), checking values, dates and that text stays text. The manual checklist gains XLSX opening and typed dates.

### 6.5 SSR

- Test in plain Node without a DOM: importing all modules does not throw; `createStore` works in memory; `download*` is a no-op.
- Smoke test in Next.js (app router) and Nuxt in `examples/` as part of CI.
- Stage 2: every new export imports without throwing in Node, Bun and Deno; `createAsyncStore` reports `memory` on the server; `cookieStorage({ cookie })` reads a header; `parseCSV`, `toZip`, `toXLSX` produce output in Node; `downloadZip`, `saveStream`, `copyToClipboard` are no-ops.

## 7. GitHub README

````markdown
# 🗄️ frontstash

[![npm](https://img.shields.io/npm/v/frontstash)](https://www.npmjs.com/package/frontstash)
[![bundle size](https://img.shields.io/bundlephobia/minzip/frontstash)](https://bundlephobia.com/package/frontstash)
[![license](https://img.shields.io/npm/l/frontstash)](./LICENSE)

**Store it, export it, download it.** Typed browser storage that never crashes your app, CSV that opens correctly in Excel in any locale, and one-line file downloads. Zero dependencies, SSR-safe, ~4 kB total.

```bash
npm i frontstash
```

## Typed storage with TTL and migrations

```ts
import { createStore } from 'frontstash/storage';

type Schema = {
  theme: 'light' | 'dark';
  draft: { title: string; body: string };
  recent: string[];
};

const store = createStore<Schema>({ namespace: 'myapp', version: 2,
  migrate: (old, from) => from === 1 ? { recent: (old as any).history ?? [] } : undefined,
});

store.set('draft', { title: 'Hi', body: '…' }, { ttl: '7d' });
store.get('theme', 'light');                  // typed: 'light' | 'dark'
store.subscribe('theme', (t) => applyTheme(t)); // fires for this tab and other tabs
```

- Never throws: private mode, full quota, sandboxed iframes and corrupted data fall back gracefully
- `Date`, `Map`, `Set`, `BigInt` survive the round trip
- Works during SSR (falls back to memory)

## CSV that Excel actually understands

```ts
import { downloadCSV } from 'frontstash';

downloadCSV(orders, 'orders.csv', {
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'customer', header: 'Customer' },
    { header: 'Total', value: (o) => o.total },
  ],
});
```

- UTF-8 BOM so non-Latin text isn't garbled
- Picks `;` or `,` automatically based on the user's locale, like Excel does
- RFC 4180 quoting for commas, quotes and line breaks
- **CSV injection protection** on by default (cells starting with `=`, `+`, `-`, `@`)
- Streaming mode for large exports: `toCSVStream(rows)`

## Downloads in one line

```ts
import { downloadFile, downloadJSON } from 'frontstash/download';

downloadJSON(state, 'backup.json');
downloadFile(blob, 'report.pdf');
```

Object URLs are revoked at the right moment, filenames are sanitized.

## API

| Import | Functions |
|---|---|
| `frontstash/storage` | `createStore`, `isStorageAvailable` |
| `frontstash/csv` | `toCSV`, `toCSVStream`, `escapeCsvCell` |
| `frontstash/download` | `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL`, `sanitizeFilename` |

## License

MIT © Your Name
````

## 8. npm specifics

```json
{
  "name": "frontstash",
  "description": "Typed localStorage with TTL, migrations & safe fallbacks + Excel-friendly CSV export + file downloads. Zero deps, SSR-safe.",
  "keywords": ["localstorage", "sessionstorage", "storage", "ttl", "typed", "csv", "excel", "export", "download", "csv-injection", "ssr"],
  "sideEffects": false,
  "browser": true,
  "exports": {
    ".":           { "types": "./dist/index.d.ts",    "import": "./dist/index.js",    "require": "./dist/index.cjs" },
    "./storage":   { "types": "./dist/storage.d.ts",  "import": "./dist/storage.js",  "require": "./dist/storage.cjs" },
    "./csv":       { "types": "./dist/csv.d.ts",      "import": "./dist/csv.js",      "require": "./dist/csv.cjs" },
    "./download":  { "types": "./dist/download.d.ts", "import": "./dist/download.js", "require": "./dist/download.cjs" },
    "./xlsx":      { "types": "./dist/xlsx.d.ts",     "import": "./dist/xlsx.js",     "require": "./dist/xlsx.cjs" }
  }
}
```

The `csv` module also works in Node (generating CSV on the server). This is worth a separate line in the README: an extra audience.

## 9. PyPI

Not applicable: the package solves browser problems. Python has the built-in `csv` module. The "CSV for Excel with BOM and injection protection" task in Python could become a small package later (see the expansion plan), but that is a separate product.

## 10. Expansion plan

### Stage 1: MVP (v0.1–v0.3)

1. **v0.1:** `download` and `csv` (the sharpest pain, a quick win).
2. **v0.2:** `storage` without migrations: namespace, TTL, fallback, quota.
3. **v0.3:** migrations, subscribe, tab sync, extended serialization.

### Stage 2: growing the modules

Specified in §4.1–§4.4, §5 and §6 (design log: `docs/design/stage-2.md`, ADRs 16–24). Implementation slices: `.scratch/stage-2/`.

- **`frontstash/storage`:**
  - validation via Standard Schema (`schema: { theme: z.enum([...]) }`): invalid data counts as corrupted;
  - an IndexedDB backend with the same API, but asynchronous (`createAsyncStore`), for large data and Blobs. A minimal IDB wrapper without dependencies;
  - value encryption via WebCrypto (`encrypt: { key }`) for sensitive drafts. The README must state honestly what this protects against (physical access to the disk) and what it does not (XSS);
  - compression of large values via `CompressionStream` (async mode);
  - a cookies adapter for data the server needs during SSR.
- **`frontstash/csv`:**
  - a `parseCSV` parser with delimiter and encoding auto-detection, including Windows-1251 via `TextDecoder('windows-1251')`, for importing files users send from 1C and old Excel. A strong niche for the Russian-speaking audience;
  - XLSX export without dependencies (a minimal SpreadsheetML generator, data and basic cell types only). This answers "can it go straight to Excel?" without 500 kB of SheetJS. Ship it as a separate subpath `frontstash/xlsx` so the rest does not bloat;
  - typed columns: dates in ISO or by locale, numbers with the locale's decimal separator.
- **`frontstash/download`:**
  - `downloadZip(files)` with a minimal ZIP generator (store without compression, or deflate via `CompressionStream`);
  - streaming save of large files via the File System Access API with a fallback;
  - `copyToClipboard(text | blob)` with an `execCommand` fallback: from the same "browser export" category.

### Stage 3: integrations

- **`@frontstash/react`:** `useStored(store, 'theme')` built on `useSyncExternalStore` (correct for SSR and concurrent rendering).
- **`@frontstash/vue`:** `useStored` as a `ref` with two-way sync.
- Adapters for Zustand persist and Pinia persist, giving their stores TTL and migrations.

### Stage 4: promotion

- Demo page: "download CSV naively" and "download via frontstash" buttons with instructions to open both files in Excel. A visible difference beats any text. Designed in ADR 24: a `site/` Vite app (as in llmmend) deployed by `pages.yml` to https://nightlightmare.github.io/frontstash/ on push to `main` only when no changesets are pending, so it shows the released code (ADR 28), built by CI on pull requests; no analytics and no third-party requests (ADR 28); pages CSV export (naive vs frontstash), XLSX export, CSV import, Storage, Downloads; English and Russian. Promotion prep (design log `docs/design/promo.md`, ADRs 28–29): `llms.txt`/`llms-full.txt` generated from the README, `context7.json`, a "More from nightlightmare" README section, repo homepage and topics.
- An article on CSV injection with a (safe) attack example and how the package closes it: such articles spread well among security people and team leads.
- A Habr article «Почему ваш CSV открывается в одну колонку» ("Why your CSV opens as a single column") for the Russian-speaking audience.

### Metrics

Downloads, the share of issues about specific browsers (goal: a steady zero of open WebKit bugs), requests for XLSX as a priority signal for `frontstash/xlsx`.
