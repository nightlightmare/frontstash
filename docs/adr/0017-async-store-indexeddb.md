# 17. `createAsyncStore`: IndexedDB layout, atomic `update`, cross-tab sync

Date: 2026-12-14 · Status: accepted

## Context

§10 asks for an IndexedDB backend "with the same API, but asynchronous (`createAsyncStore`)" and a
minimal dependency-free IndexedDB wrapper. Choices that are hard to change later: the database
layout (it lives in users' browsers), the record format, how `update` stays atomic when values
pass through async codecs, and how other tabs learn about changes.

## Decision

- `createAsyncStore<S>(opts): AsyncStore<S>` in `frontstash/storage`. Every `Store` method returns
  a Promise; `subscribe` is synchronous; `backend` is `'indexeddb' | 'memory'`. Options as
  `createStore` minus custom backends, plus `backend?: 'indexeddb' | 'memory'`,
  `database?: string` (default `'frontstash'`), `compress`, `encrypt` (ADR 18).
- **Layout:** one database (`database`, IndexedDB version `1`) with one object store `kv`, string
  keys `"namespace:key"`; namespace scans use `IDBKeyRange.bound(prefix, prefix + '￿')`. The
  schema never changes, so no upgrade ever blocks on other tabs.
- **Records:** the envelope `{ v, e?, a?, d }` stored as a structured clone; `d` is the value
  (Blobs, Files, Dates, Maps… stored natively). With a codec, `d` is a `Uint8Array` and `c` holds
  flags (ADR 18).
- **`update`** runs under `navigator.locks.request('frontstash:<database>:<ns:key>')`, or a per-key
  promise chain in this tab when Web Locks are missing. `fn` is synchronous. A single IndexedDB
  transaction cannot span the `await`s of codecs and async schemas.
- **Availability:** opened on first use; no `indexedDB`, an error or an open blocked for more than
  3 s → `onError('unavailable')` and a memory fallback holding `structuredClone`d envelopes
  (or failing writes with `fallback: 'none'`).
- **Connections:** one per database, module-level cache; closed on `versionchange`, dropped on
  `close`; an `InvalidStateError` reopens once and retries. No public `close()`.
- **Sync:** the local bus as in ADR 12; other tabs through
  `BroadcastChannel('frontstash:<database>')` messages with the full key. The receiving channel
  lives while there are subscriptions; posts use a short-lived channel.
- Quota policies, TTL, versions, migrations and schema behave as in `createStore`.

## Alternatives considered

- A database or object store per namespace: needs version upgrades that block on open tabs.
- Using the sync store's serializer: loses native Blob storage, the main reason to use IndexedDB.
- `localStorage` pings for sync: writes to a quota-limited storage for every change.
