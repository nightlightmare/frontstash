# site: storage demo (survives reload, migrations, quota and private-mode fallback, tab sync)

Spec: `docs/spec.md` §4.1. ADRs 6–12, 17, 18, 28. Design log Q16, Q20, Q31.

## What to build

On `/frontstash/storage/` and `/frontstash/ru/storage/`, five panels, all data under namespaces
starting with `frontstash-demo` and the IndexedDB database `frontstash-demo`:

1. **Survives reload:** a typed draft form (`createStore<{ draft: { title: string; body: string
   } }>`), saved on input; a "Reload page" button; a key with a 30 s TTL and a countdown (text
   updated at most once per second).
2. **Migrations:** "Write v1 data" writes a raw v1 envelope in the old shape; "Open as v2"
   creates the store with `version: 2` and `migrate`; show raw before/after JSON.
3. **Quota and private mode:** a store over an in-page `StorageLike` with a 4 KB fake quota
   showing `evict-expired`, `evict-lru` and `onError('quota')` with `set` returning `false`; a
   backend whose `setItem` throws showing the memory fallback (`store.backend`). Show
   `isStorageAvailable('local')` and advise opening the page in a private window. Never write to
   the real `localStorage` until full.
4. **Tab sync:** "Open in another tab" link; `subscribe` log showing `source: 'local'` and
   `'other-tab'`.
5. **Large values:** `createAsyncStore` storing a generated Blob and reading it back after
   reload; an "encrypt" toggle using a non-extractable `CryptoKey` generated per visit (explain it
   is gone after reload, so encrypted records then read as `corrupt`).

- "Clear demo data": removes only `frontstash-demo*` keys and deletes the `frontstash-demo`
  database.
- Privacy note of Q20 on this page.

## Acceptance criteria

- [ ] Unit tests for the fake-quota `StorageLike` (throws `QuotaExceededError` past 4 KB) and the
      v1 → v2 migration function.
- [ ] `e2e-site/storage.spec.ts`: the draft survives `page.reload()`; the migration panel shows
      the v2 value; the quota panel reports `set` = `false` and the `quota` error; two pages in
      one context see each other's writes as `other-tab`; the Blob survives reload; "Clear demo
      data" leaves a key written by another namespace (simulating llmmend) untouched. Axe passes.
- [ ] No changeset.

Depends on 01.
