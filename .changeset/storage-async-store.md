---
'frontstash': minor
---

Storage: `createAsyncStore()`, the `createStore` API over IndexedDB with Promises. Values are kept as
structured clones, so `Blob`, `File`, `ArrayBuffer`, `Date`, `Map`, `Set` and `BigInt` are stored
natively; TTL, versions and migrations, schemas (async validators too), quota policies and
namespaces work as in `createStore`. `update` is atomic across tabs (Web Locks), `subscribe` hears
other tabs through `BroadcastChannel`, and an unavailable IndexedDB (server, private modes, blocked
opens) falls back to memory with `onError('unavailable')`. Exported from `frontstash/storage` and
the root.
