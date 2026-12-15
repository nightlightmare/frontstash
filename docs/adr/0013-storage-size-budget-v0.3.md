# 13. Storage size budget for v0.3: 2.2 kB

Date: 2026-12-13 · Status: accepted; amends the storage budget of
[ADR 5](0005-package-layout-and-size-budgets.md)

## Context

§5 budgets `frontstash/storage` at 2 kB min+gzip. v0.2 measured 1.63 kB. v0.3 adds the typed
serializer (~0.2 kB), migrations and `subscribe` with the local bus and `storage` listener
(~0.3 kB). All of it lives inside `createStore` (the serializer is the default, the rest are
options and methods), so a typical import (`{ createStore }`, 2.12 kB) is practically the whole
subpath (2.15 kB): there is no tree-shakable part to leave out of the budget, as ADR 5 did for
`downloadCSV`.

Shortening every `StashError` message saved about 90 B; further golfing (lookup tables,
dropping listener cleanup and callback isolation) saved 5–20 B each at a cost in readability or
behaviour.

## Decision

- The `frontstash/storage` `size-limit` is **2.2 kB** min+gzip; the root entry **3.5 kB** (raised to
  3.6 kB by ADR 16, 3.85 kB by ADR 21 and 4.25 kB by ADR 19 for `cookieStorage`, 6.75 kB by ADR 17 for `createAsyncStore`, 7.6 kB by ADR 25 for ZIP, 7.9 kB by ADR 26 for `saveStream`).
- The 2 kB of §5 is kept as a target: features that would push storage further must come with
  savings or a split into a separate subpath.

## Alternatives considered

- Make the typed serializer opt-in (`serialize` defaults to `JSON`): fits 2 kB (1.95 kB), but
  contradicts §4.1 ("by default JSON with Date, Map, Set, BigInt").
- Drop callback isolation and listener removal: ~30 B, still over budget.
