# Glossary

Terms used across frontstash code, docs and issues.

- **Subpath**: a separately importable entry of the package (`frontstash/storage`,
  `frontstash/csv`, `frontstash/download`, `frontstash/xlsx`). Each has its own size budget.
- **SSR-safe**: importing a module never touches `window`, `document`, `navigator` or storage;
  globals are read lazily when a function runs. On the server, browser-only actions are no-ops.
- **No-op on the server**: a `download*` call without a DOM does nothing except a dev warning
  (silenced in production).
- **Dev warning**: `console.warn` prefixed with `[frontstash]`, skipped when
  `NODE_ENV === 'production'`.
- **Cell**: one CSV field after rendering, guarding and quoting (`escapeCsvCell` produces one).
- **Column**: a `Column<R>` describing one CSV field per row: `header`, and `key` or `value`,
  optionally `format`.
- **Injection guard**: the OWASP CSV-injection defence: a `'` prefix on text cells starting with
  `=`, `+`, `-`, `@`, tab or CR, so spreadsheets do not evaluate them as formulas. Numbers are
  never guarded.
- **BOM**: the UTF-8 byte order mark (`EF BB BF`, `﻿`) at the start of CSV output; Excel
  needs it to read the file as UTF-8.
- **Auto delimiter**: `delimiter: 'auto'`: `;` when the locale's decimal separator is a comma
  (ru, de, fr…), `,` otherwise. Mirrors what Excel expects for that locale.
- **Delimiter detection**: `parseCSV`'s `delimiter: 'auto'` (not the writer's locale-based
  **auto delimiter**): of `;` `,` tab `|`, the one with the same non-zero count outside quotes on
  the most of the first 10 records (≤ 64 KiB); ties → higher count → that order; none → `,`.
- **Encoding detection**: `parseCSV`'s `encoding: 'auto'` for byte input: BOM → strict UTF-8 →
  `windows-1251` when bytes `0xC0–0xFF` are ≥ 30% of letter bytes → else `windows-1252`.
- **Lenient parsing**: `parseCSV` reads malformed CSV the way Excel does (stray quotes are text,
  an unterminated quote runs to the end) and never throws on content.
- **Revoke delay**: the ~1 s wait between clicking a download link and calling
  `URL.revokeObjectURL`; revoking sooner cancels downloads in Safari.
- **StashError**: the single error type frontstash reports, with a `code`
  (`unavailable` | `quota` | `corrupt` | `migration_failed`).
- **Store**: what `createStore` returns: typed `get`/`set`/`update`/`remove`/`has`/`keys`/
  `clear`/`purgeExpired`/`subscribe` over one namespace of one backend.
- **Namespace**: the store's key prefix; key `theme` of namespace `app` is stored as `app:theme`.
  Non-empty, without `:`. `clear()` and eviction never leave it.
- **Backend**: where a store keeps its data: `'local'` (`localStorage`), `'session'`
  (`sessionStorage`), `'memory'` (a private in-memory map) or a custom **StorageLike** (any object
  with `getItem`/`setItem`/`removeItem`/`key`/`length`). `store.backend` reports the one in use
  (`'custom'` for a StorageLike).
- **Fallback**: what a store uses when `'local'`/`'session'` is unavailable: `'memory'`
  (default) or `'none'` (writes are dropped and fail).
- **Probe**: the test write and removal `isStorageAvailable` performs to decide whether a Web
  Storage really works; cached per kind.
- **Envelope**: the stored form of every value, `{"v":<version>,"e":<expiry>,"a":<last use>,"d":<data>}`;
  `e` only with a TTL, `a` only with `evict-lru` (set on write, refreshed by `get` at most once
  per 60 s per key).
- **TTL**: time to live of an entry: milliseconds or `'30s'`, `'15m'`, `'2h'`, `'7d'`. An
  **expired** entry reads as missing and is removed on read or by `purgeExpired()`.
- **Live entry**: a stored, valid, unexpired envelope. `has`, `keys` and `get` only see live
  entries.
- **Corrupt entry**: a stored value that cannot be deserialized, is not an envelope, or has a
  version newer than the store's. Reported as `StashError('corrupt')`, read as missing, left in
  place until overwritten or cleared.
- **Quota policy**: `onQuotaExceeded`, what `set` does when the storage is full: `evict-expired`
  (default), `evict-lru` (then least recently used entries) or `throw`.
- **Version**: the store's data format version (`version`, default `1`), written to every
  envelope as `v`.
- **Stale record**: a live entry whose `v` is lower than the store's version; it is migrated (or,
  without `migrate`, removed) before it is read.
- **Migration**: running `migrate({ [key]: oldValue }, fromVersion)` on a stale record. It
  returns a **migration patch**: store keys to write with the current version (a missing own key
  removes the record, so a patch can rename keys); `undefined` deletes the record. A throwing
  migration is reported as `StashError('migration_failed')` and leaves the record in place.
- **Tagged value**: how the default serializer stores what plain JSON cannot: a string starting
  with `\0` and a type letter (`B` BigInt, `D` Date, `u` undefined, `M` Map, `S` Set, `s` an
  escaped string).
- **Subscription**: a `subscribe(key, cb)` registration; `cb(value, source)` runs after every
  change of that key and gets the value as `get(key)` returns it.
- **Source**: who changed a subscribed key: `'local'` (a store in this tab) or `'other-tab'` (a
  `storage` event from another tab of the origin).
- **Local bus**: the in-tab registry of subscriptions that notifies every store sharing the same
  storage object, since the `storage` event does not fire in the tab that wrote.
- **Excel compatibility check**: the `excel-compat` CI job: LibreOffice headless converts the
  fixture CSV to XLSX with **Excel-like filter options** (the locale's separator and language,
  UTF-8, formulas evaluated) and SheetJS reads it back (ADR 14). The `toXLSX` fixture goes
  XLSX → CSV → XLSX through LibreOffice and is checked the same way.
- **Negative control**: a copy of the fixture without the injection guard; its `=SUM(...)` must
  come back as a formula, proving the check can detect a missing guard.
- **Manual compatibility checklist**: `docs/excel-checklist.md`, the pre-major-release check in
  Excel 365 (Windows, RU and EN), Excel for Mac, Numbers and Google Sheets.
- **SSR example**: a standalone app in `examples/` (Next.js app router, Nuxt) that installs the
  built package and uses it during server rendering; not published (ADR 15).
- **SSR smoke test**: `pnpm smoke:ssr <example>`: starts a built example and checks markers in its
  server-rendered HTML.

## Stage 2 terms

- **Schema**: the per-key Standard Schema map of a store (`schema: { theme: z.enum([...]) }`).
  Values are validated on read; a value that fails is a corrupt entry (ADR 16).
- **Async store**: what `createAsyncStore` returns: the `Store` API with Promises, backed by
  IndexedDB (database `frontstash`, object store `kv`) or memory (ADR 17).
- **Receiving channel**: the `BroadcastChannel('frontstash:<database>')` an async store opens while
  it has subscriptions, to hear other tabs; it closes with the last `unsubscribe` (ADR 17).
- **Update lock**: the Web Lock `frontstash:<database>:<namespace>:<key>` that `update` of an async
  store holds while it reads and writes, so concurrent updates in any tab lose nothing.
- **Codec**: the async store's optional value pipeline: serialize → compress → encrypt. **Codec
  flags** (`c` in the envelope: `1` compressed, `2` encrypted) say how a record was encoded, so
  every record decodes on its own (ADR 18).
- **Fail closed**: an encrypting store without WebCrypto refuses to write instead of writing
  plaintext.
- **Cookie storage**: `cookieStorage()`, a `StorageLike` over `document.cookie`. A **cookie
  snapshot** is one built from a `Cookie` header on the server; it is read-only (ADR 19).
- **Detection**: what `parseCSV` does with `'auto'`: picks the delimiter by consistent counts and
  the encoding by BOM, strict UTF-8, then windows-1251/1252 by high-byte density (ADR 20).
- **Typed column**: a CSV or XLSX column with `type: 'number' | 'date' | 'datetime'`; dates are
  written so spreadsheets recognise them (ADR 21).
- **ZIP writer**: the internal ZIP generator shared by `toZip` and `toXLSX`: UTF-8 names,
  `deflate-raw` when available and smaller, no ZIP64 (ADR 22).
- **Serial date**: how XLSX stores a date: days since 1899-12-30 as a number (the 1900 system),
  styled with a date format. `toXLSX` writes wall time in `timeZone`, one day less before
  1900-03-01 because Excel counts a 29 February 1900 (ADR 22).
- **Inline string**: an XLSX text cell holding its text (`t="inlineStr"`) instead of an index into
  a shared-strings part; never a formula, so XLSX needs no injection guard.
- **Streaming save**: `saveStream`, piping a stream into a file chosen with the File System Access
  picker (Chromium), or the **fallback download**: buffering into a Blob and `downloadFile`
  (ADR 23).
- **Demo site**: the GitHub Pages site under `site/` (https://nightlightmare.github.io/frontstash/),
  a Vite app built from `src/`, in English and Russian (ADR 24).
- **Release gate**: the demo site deploys only when no changesets are pending, so it shows what
  npm has (`scripts/pages-gate.mjs`, ADR 28).
