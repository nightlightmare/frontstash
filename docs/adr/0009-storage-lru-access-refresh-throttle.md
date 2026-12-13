# 9. `evict-lru`: refresh the access time at most once per minute

Date: 2026-12-13 · Status: accepted; amends [ADR 8](0008-storage-quota-policies.md)

## Context

ADR 8 refreshed the envelope's `a` (last use) field on every successful `get` with
`onQuotaExceeded: 'evict-lru'`. That turns every read into a write: hot keys read in a loop or on
every render rewrite the same value over and over, and each write to `localStorage` fires a
`storage` event in every other tab of the origin.

## Decision

- `get` rewrites `a` only when the stored access time is **older than 60 s** (`now - a > 60000`).
  Reads within a minute of the last recorded use do not write. Entries without `a` get one on
  their first read.
- The throttle is stateless: it compares against the `a` already in the envelope, so it holds
  per key and across store instances and tabs, with no in-memory bookkeeping.
- Writes (`set`, `update`) still record the current time.

## Consequences

- LRU order has a resolution of about a minute: two entries used within the same minute may be
  evicted in either order. For a quota fallback this is good enough.
- At most one extra write (and one cross-tab `storage` event) per key per minute from reads.
