# storage: createAsyncStore on IndexedDB

Part of #6. Spec: `docs/spec.md` §4.1 "Stage 2 additions"; ADR 17; design log Q25–Q34.

## What to build

`createAsyncStore<S>(opts: AsyncStoreOptions<S>): AsyncStore<S>` in `src/storage/async-store.ts`
with a minimal IndexedDB wrapper in `src/storage/idb.ts`; exported from `frontstash/storage` and
the root. `compress` and `encrypt` are not part of this slice: 04 and 05 add them to the type and
the implementation. Keep the read/write path a single encode/decode point so they can plug in.

- Database `opts.database ?? 'frontstash'`, version 1, object store `kv`, keys `"namespace:key"`,
  envelope `{ v, e?, a?, d }` stored as a structured clone.
- Same semantics as `createStore` for TTL, versions/migrations (migrate all stale records on first
  use), schema (sync and async validators), quota policies (incl. `evict-lru` with the 60 s
  access-refresh throttle), corrupt entries, `undefined` removes.
- `update` under `navigator.locks.request('frontstash:<database>:<ns:key>')`, else a per-key
  promise chain; `fn` synchronous.
- Lazy open on first call; missing `indexedDB`, `open` error, `SecurityError` or blocked > 3 s →
  `onError('unavailable')` + memory fallback (`structuredClone`d envelopes) or `fallback: 'none'`.
- Connection cache per database; close on `versionchange`; drop on `close`; one reopen + retry on
  `InvalidStateError`.
- `subscribe`: local bus; `BroadcastChannel('frontstash:<database>')` posting `{ k }` from a
  short-lived channel after every successful write/remove/clear key/LRU eviction; receiver open
  only while subscribed.
- `backend`: `Promise<'indexeddb' | 'memory'>`.

## Acceptance criteria

- [ ] Add `fake-indexeddb` as a dev dependency; port the `createStore` unit suite to the async
      store; add Blob/Date/Map/BigInt values, `DataCloneError` rejection, concurrent `update`s
      (no lost increments), memory fallback paths, blocked open, connection loss + retry,
      `BroadcastChannel` messages (mocked), listener/channel cleanup after last unsubscribe.
- [ ] Property test: any structured-clonable value from a generator survives set → get.
- [ ] e2e (3 browsers): persistence across reload, a `Blob` value, two-tab sync with
      `source: 'other-tab'`, WebKit ephemeral context.
- [ ] SSR test: memory backend in Node; nothing touched at import.
- [ ] Coverage thresholds pass; new files fully covered except browser-only branches (listed in
      the PR).
- [ ] `size-limit` entry `frontstash/storage { createAsyncStore }` ≤ **2.8 kB** (budget shared with
      04 and 05: leave room, aim ≤ 2.2 kB here); `{ createStore }` unchanged; subpath and root at
      measured + margin.
- [ ] README: "Large data: IndexedDB" section, API table row, `navigator.storage.persist()` note.
- [ ] Changeset (`minor`).

Depends on 01 (shares the schema types and the validation step).
