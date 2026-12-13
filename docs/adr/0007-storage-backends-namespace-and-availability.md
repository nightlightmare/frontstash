# 7. Storage backends, namespaces and availability

Date: 2026-12-13 · Status: accepted

## Context

The spec asks for a namespace prefix `"ns:key"`, a `'memory'` backend, `fallback: 'memory' | 'none'`,
an availability probe by test write with a cached result, and a `backend` getter reporting the
storage "actually used". It does not say when the probe runs, whether memory stores are shared,
what `fallback: 'none'` does, or how namespaces like `a` and `a:b` coexist.

## Decision

- **Namespace.** Must be non-empty and must not contain `:`; otherwise `createStore` throws a
  `TypeError`. With `a:b` allowed, key `b:c` in namespace `a` and key `c` in namespace `a:b` would
  share `a:b:c`, and `clear()` on `a` would wipe `a:b`. Keys may contain anything.
- **Lazy resolution.** `createStore` touches no storage. The backend is resolved on the first
  call (including reading `store.backend`) and then fixed for the store's lifetime.
- **Probe.** `isStorageAvailable(kind)` writes and removes `__frontstash_probe__` on
  `window.localStorage`/`window.sessionStorage`; any exception (a throwing property getter in
  sandboxed iframes, a throwing `setItem` in old Safari private mode or with a full quota) means
  unavailable. The result is cached per kind for the page's lifetime. Without `window` (SSR, Deno,
  Bun, workers) it returns `false` without caching; Deno's and Node's global `localStorage` are
  deliberately ignored, so server code never shares or persists state.
- **Memory.** `'memory'` and the memory fallback use a **private** `MemoryStorage` per store.
  A shared module-level map would leak data between requests during SSR.
- **Fallback.** When `'local'`/`'session'` is unavailable, `onError(StashError('unavailable'))`
  fires once at resolution. With `fallback: 'memory'` (default) the store works in memory and
  `backend` is `'memory'`. With `fallback: 'none'` reads behave as empty, `remove`/`clear`/
  `purgeExpired` do nothing, every write returns `false` and reports `unavailable`, and `backend`
  stays the requested kind (`'local'`/`'session'`), since no other storage is in use.
- **Custom backends.** A `StorageLike` is used as is (no probe) and reported as `'custom'`.
  A read that throws reports `unavailable` and acts as missing; a write that throws something
  other than a quota error reports `unavailable` and returns `false`.
- **`onError`.** Optional; without it errors are silent (no dev warning), since an unavailable
  storage is the normal case during SSR.
