# 8. Storage quota handling

Date: 2026-12-13 · Status: accepted; access time refresh on `get` amended by
[ADR 9](0009-storage-lru-access-refresh-throttle.md)

## Context

§4.1 lists `onQuotaExceeded: 'evict-expired' | 'evict-lru' | 'throw'`, "default 'evict-expired',
then throw", while the test plan (§6.1) says that after eviction fails "`set` returns `false`".
It does not define how a quota error is recognized, what LRU is measured by, or which entries
may be evicted.

## Decision

- **Detection.** A `setItem` error is a quota error when its `name` is `QuotaExceededError` or
  `NS_ERROR_DOM_QUOTA_REACHED` (old Firefox), or its `code` is `22` (legacy WebKit/Chromium) or
  `1014` (old Firefox).
- **Scope.** Eviction only ever removes entries of the store's own namespace, never the key being
  written, and never corrupt entries.
- **`'evict-expired'` (default).** Remove this namespace's expired entries and retry once. If
  nothing expired or the retry fails, report `StashError('quota')` and return `false`. "Then
  throw" in the spec is read as "then fail": `set` keeps its `boolean` contract and never throws
  unless asked to.
- **`'evict-lru'`.** Remove expired entries first, then the least recently used entry, one at a
  time, retrying after each, until the write fits or nothing is left (then `quota` + `false`).
  Use is tracked in the envelope's `a` field: set on every write and refreshed on a successful
  `get` (best effort; a failing refresh is ignored) at most once per 60 s per key, see
  [ADR 9](0009-storage-lru-access-refresh-throttle.md). Entries without `a` (written by a store
  with another policy) count as the oldest. Tracking costs extra writes on `get`, which is why it
  is only on with this policy.
- **`'throw'`.** No eviction: report `StashError('quota')` via `onError` and throw the same error
  from `set`/`update`. The only case where the store throws at runtime.

The spec's `onQuotaExceeded` comment has since been corrected to match this decision (`set`
returns `false` and calls `onError`; only `'throw'` throws).
