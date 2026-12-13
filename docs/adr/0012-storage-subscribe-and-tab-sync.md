# 12. Storage `subscribe` and tab sync

Date: 2026-12-13 · Status: accepted

## Context

§4.1 adds `subscribe(key, cb: (value, source: 'local' | 'other-tab') => void): () => void`;
§5 says the `storage` event does not fire in the tab that wrote, so a local bus covers that tab
and both sources look the same to subscribers. The spec leaves open which changes notify, what
value is delivered, how stores share the bus, and what happens to a throwing callback.

## Decision

- **Local bus.** One module-level set of subscriptions, keyed by the storage object and the full
  key. Any store of this tab writing to the **same storage object** notifies them, so two stores
  with the same namespace on `localStorage` see each other's writes. Memory stores have private
  storage (ADR 7), so they only notify their own subscribers.
- **What notifies (`'local'`).** A successful `set` or `update`, `remove`, `clear()` (once per
  removed key) and an `evict-lru` eviction of a live entry. Failed writes do not notify. Every
  successful write notifies, even if the value is unchanged. Expiry, `purgeExpired()` and
  migrations do not notify.
- **Other tabs (`'other-tab'`).** A `storage` event whose `storageArea` is the store's storage
  and whose key matches; a `null` key (another tab called `localStorage.clear()`) notifies every
  subscriber of that storage. `'local'`, `'session'` and a custom backend that is the real
  `localStorage`/`sessionStorage` receive these events; `'memory'` and other custom backends do
  not. Browsers only fire `storage` for actual changes.
- **Value.** The callback gets `store.get(key)` of the subscribing store, read right after the
  change: deserialized, migrated, `undefined` when removed, expired or corrupt. A corrupt value
  from another tab is reported through `onError` as usual.
- **Listener lifecycle.** The `window` `storage` listener is added with the first subscription
  and removed with the last, so nothing is registered at import (SSR-safe). Without `window`
  (SSR, workers) only the local bus works.
- **Throwing callbacks** do not stop other subscribers or the write: the error is rethrown from a
  `setTimeout`, so it still reaches the console and global error handlers.
- **`subscribe` resolves the backend** (like every other call), so with an unavailable storage it
  subscribes to the memory fallback.
