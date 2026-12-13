---
'frontstash': minor
---

Add `frontstash/storage`: `createStore` and `isStorageAvailable` (migrations, `subscribe` and extended serialization follow in v0.3).

- Typed `get`/`set`/`update`/`remove`/`has`/`keys`/`clear`/`purgeExpired` under a `namespace:` prefix; `clear()` only touches its own namespace.
- Backends `'local'`, `'session'`, `'memory'` or any `StorageLike`; availability is checked with a cached test write, and unavailable storage (SSR, sandboxed iframes, old Safari private mode) falls back to memory (`fallback: 'none'` to opt out). `store.backend` reports the storage in use.
- TTL in milliseconds or as `'30s'`, `'15m'`, `'2h'`, `'7d'`; values are stored in a compact `{"v":1,"e":…,"d":…}` envelope.
- Full quota is detected across browsers (`QuotaExceededError`, `code 22`, `NS_ERROR_DOM_QUOTA_REACHED`) and handled by `onQuotaExceeded`: evict expired entries (default), evict least recently used entries (reads refresh the last-use time at most once per minute per key), or throw. After failed eviction `set` returns `false` and reports via `onError`; it throws only with `'throw'`.
- Corrupt data is reported via `onError` and reads as missing, so `get` returns your fallback.
- The root entry re-exports the storage API.
