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

## Implementation note (2026-12-14)

Decisions the implementation had to make beyond the text above:

- **Posting through the own receiver.** `BroadcastChannel` delivers to every other channel object
  of the same name, including those of the posting tab, so a short-lived channel would make this
  tab's receiver report its own write as `'other-tab'`. While this tab has a receiving channel for
  the database, posts go through it (a channel never hears itself); otherwise a short-lived
  channel is opened, posted to and closed. Messages stay `{ k }`.
- **A separate local bus.** Async stores keep their own in-tab subscription set keyed by the
  storage object (one shared IndexedDB wrapper per database, a private one per memory store), not
  the Web Storage bus of ADR 12: their callbacks only start a read, so they never throw
  synchronously, and no `storage` listener is added. A callback that throws surfaces as an
  unhandled rejection instead of a rethrown error; neither affects the write or other subscribers.
- **Memory fallback is private per store**, as in `createStore`: two stores on an unavailable
  database do not see each other's data or notifications.
- **The 3 s limit counts from `open()`**, not from the `blocked` event, so an open that never
  settles (seen in Safari) also falls back. A connection that arrives after the timeout is closed.
  A failed open is not cached: the next store tries again.
- **What rejects.** Only programmer errors: an invalid namespace (throws at creation), an invalid
  TTL (`TypeError`), a `DataCloneError`, a `StashError('quota')` with `onQuotaExceeded: 'throw'`
  and a throwing `update` callback or schema validator. Every other failure of a transaction,
  scan or removal is reported as `unavailable` and resolves (`false`, `undefined`, `[]`, `0`).
- **`fallback: 'none'`** resolves `backend` to `'indexeddb'`, the requested storage, as
  `createStore` reports `'local'` in that case. `serialize`/`deserialize` are accepted by the type
  but unused until codecs land (ADR 18).
- **Without Web Locks** `update` calls are chained per lock name in a module-level map; an entry
  stays after it settles (one resolved promise per key ever updated).

Size: `{ createAsyncStore }` measures **2.50 kB** (limit 2.8 kB). The issue aimed at ≤ 2.2 kB to
leave room for compression and encryption; after compaction (an own local bus instead of the Web
Storage one, the backend kind derived from the storage object, one `run` helper for every
transaction) the async store is the sync store's logic plus the IndexedDB wrapper (~0.3 kB) plus
locks and channels (~0.15 kB), so it cannot fall below `createStore`'s 2.16 kB without dropping
specified behaviour. ADR 18 has about 0.3 kB left under 2.8 kB; it may need to raise the budget.
The full `frontstash/storage` limit moves to 4.35 kB (measured 4.26 kB) and the root to 6.75 kB
(measured 6.64 kB once merged with `cookieStorage`, typed CSV columns and `parseCSV`).
