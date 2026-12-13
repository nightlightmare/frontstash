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
`🗄️ Store it, export it, download it: typed browser storage with TTL & migrations, CSV that opens correctly in Excel, one-line downloads.`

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

### 4.3 `frontstash/download`

```ts
function downloadFile(data: string | Blob | ArrayBuffer | Uint8Array, filename: string, opts?: { mime?: string }): void;
function downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void;
function downloadCSV<R extends object>(rows: Iterable<R>, filename: string, opts?: CsvOptions<R>): void;
function downloadURL(url: string, filename?: string): void;  // for same-origin and data:/blob: URLs
function sanitizeFilename(name: string, opts?: { replacement?: string; maxLength?: number }): string;
```

## 5. Architecture

```
frontstash/
├─ src/
│  ├─ shared/
│  │  ├─ env.ts            # isBrowser, lazy window/document getters (SSR-safe)
│  │  ├─ serialize.ts      # JSON with types: Date, Map, Set, BigInt, undefined in objects
│  │  └─ errors.ts         # StashError with codes: unavailable | quota | corrupt | migration_failed
│  ├─ storage/
│  │  ├─ probe.ts          # availability check (test write/remove), cached result
│  │  ├─ memory.ts         # MemoryStorage compatible with StorageLike
│  │  ├─ envelope.ts       # { v, e, d } wrapping, TTL check
│  │  ├─ evict.ts          # space eviction strategies
│  │  ├─ events.ts         # 'storage' listener + local bus for the current tab
│  │  └─ store.ts
│  ├─ csv/
│  │  ├─ escape.ts
│  │  ├─ locale.ts         # delimiter choice via Intl.NumberFormat(locale).formatToParts
│  │  ├─ csv.ts
│  │  └─ stream.ts
│  └─ download/
│     ├─ download.ts
│     └─ filename.ts
└─ package.json            # exports: ".", "./storage", "./csv", "./download"; sideEffects: false
```

**Key decisions:**

- **SSR safety.** No module touches `window`, `document` or `localStorage` on import. Access is lazy, at the first call. On the server, `createStore` with `fallback: 'memory'` works in memory, and `download*` is a no-op with a warning in dev mode.
- **Availability check** is done with a test write. The mere presence of `window.localStorage` guarantees nothing: in private mode of old Safari versions the object exists, but `setItem` throws.
- **Tab sync.** The `storage` event does not fire in the same tab, so an internal bus is used for the current tab. As a result, `subscribe` fires the same way for both sources, with a `source` flag.
- **CSV delimiter choice:** if the locale's decimal separator is a comma, `;` is used. This is how Excel behaves, and it is detected via `Intl` without locale tables.
- **CSV injection protection** follows the OWASP recommendation: a `'` prefix for values starting with dangerous characters. Numbers (type `number`) are not escaped, so negative numbers stay numbers.
- **Downloads:** `revokeObjectURL` is called via `setTimeout(…, 0)` after `click`, and for Safari with a ~1 s delay. The `<a>` element is added to the DOM, otherwise Firefox does not download.
- **Size budget:** storage ≤ 2.2 kB (2 kB before v0.3, see ADR 13), csv ≤ 1.2 kB, download ≤ 0.6 kB min+gzip. A module budget applies to its typical import (e.g. download without `downloadCSV`, which pulls in the CSV writer); the full subpath and the root entry have their own limits in `size-limit`.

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

### 6.2 Property-based

- For any strings with any characters, `parseCSV(toCSV(rows))` returns the original `rows`. The reference parser `papaparse` is used only as a dev dependency.
- For any values supported by the serializer, the set → get round trip preserves the value.

### 6.3 Real browsers (Playwright: Chromium, Firefox, WebKit)

- Real download: the Playwright `download` event, checking the file name and the content byte for byte (including the BOM).
- Sync of two tabs via a real `storage` event.
- Quota overflow with real data (~5–10 MB) and a check of the eviction strategy.
- WebKit in an ephemeral context as an approximation of private mode.

### 6.4 Excel compatibility (automated approximation)

- In CI, LibreOffice headless converts the generated CSV to XLSX with filter options mimicking the Russian locale. The XLSX is then read with SheetJS, checking the column count, Cyrillic and that cells with `=SUM(...)` stayed text.
- Manual checklist before major releases: Excel 365 Windows (RU and EN locale), Excel for Mac, Numbers, Google Sheets (import).

### 6.5 SSR

- Test in plain Node without a DOM: importing all modules does not throw; `createStore` works in memory; `download*` is a no-op.
- Smoke test in Next.js (app router) and Nuxt in `examples/` as part of CI.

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
    "./download":  { "types": "./dist/download.d.ts", "import": "./dist/download.js", "require": "./dist/download.cjs" }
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

- Demo page: "download CSV naively" and "download via frontstash" buttons with instructions to open both files in Excel. A visible difference beats any text.
- An article on CSV injection with a (safe) attack example and how the package closes it: such articles spread well among security people and team leads.
- A Habr article «Почему ваш CSV открывается в одну колонку» ("Why your CSV opens as a single column") for the Russian-speaking audience.

### Metrics

Downloads, the share of issues about specific browsers (goal: a steady zero of open WebKit bugs), requests for XLSX as a priority signal for `frontstash/xlsx`.
