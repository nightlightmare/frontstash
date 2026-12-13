# Glossary

Terms used across frontstash code, docs and issues.

- **Subpath**: a separately importable entry of the package (`frontstash/storage`,
  `frontstash/csv`, `frontstash/download`). Each has its own size budget.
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
- **Revoke delay**: the ~1 s wait between clicking a download link and calling
  `URL.revokeObjectURL`; revoking sooner cancels downloads in Safari.
- **StashError**: the single error type frontstash reports, with a `code`
  (`unavailable` | `quota` | `corrupt` | `migration_failed`).
- **Store**: what `createStore` returns: typed `get`/`set`/`update`/`remove`/`has`/`keys`/
  `clear`/`purgeExpired` over one namespace of one backend.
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
- **Envelope**: the stored form of every value, `{"v":1,"e":<expiry>,"a":<last use>,"d":<data>}`;
  `e` only with a TTL, `a` only with `evict-lru` (set on write, refreshed by `get` at most once
  per 60 s per key).
- **TTL**: time to live of an entry: milliseconds or `'30s'`, `'15m'`, `'2h'`, `'7d'`. An
  **expired** entry reads as missing and is removed on read or by `purgeExpired()`.
- **Live entry**: a stored, valid, unexpired envelope. `has`, `keys` and `get` only see live
  entries.
- **Corrupt entry**: a stored value that cannot be deserialized or is not an envelope. Reported
  as `StashError('corrupt')`, read as missing, left in place until overwritten or cleared.
- **Quota policy**: `onQuotaExceeded`, what `set` does when the storage is full: `evict-expired`
  (default), `evict-lru` (then least recently used entries) or `throw`.
