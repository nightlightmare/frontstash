# 6. Storage v0.2: API scope, envelope, TTL and `update`

Date: 2026-12-13 · Status: accepted; envelope version and default serializer amended by
[ADR 10](0010-storage-default-serializer.md) and [ADR 11](0011-storage-versions-and-migrations.md)

## Context

`docs/spec.md` §4.1 defines the full storage API, but §10 ships it in two steps: v0.2 without
migrations, v0.3 with migrations, `subscribe`, tab sync and extended serialization. The spec also
leaves open how the serializer relates to the envelope, what `update` does with an existing TTL,
how invalid TTLs and `undefined` values behave, and what counts as corrupt data.

## Decision

- **Scope.** v0.2 ships `createStore` and `isStorageAvailable` with every `Store` member except
  `subscribe`, and every `StoreOptions` field except `version` and `migrate`. They arrive in v0.3
  without breaking changes. `StoreOptions<S>` keeps its type parameter so the signature matches
  the spec.
- **Envelope.** Every value is stored as `{"v":1,"e":<expiry ms>,"d":<value>}`; `e` only when a TTL
  is set. `v` is always `1` until `version` exists. With `onQuotaExceeded: 'evict-lru'` the
  envelope also carries `a` (last use, ms), written as `{v, e, a, d}`.
- **Serializer.** `serialize`/`deserialize` work on the **whole envelope**, not on `d`. The stored
  string stays a single JSON document (`"d"` is a value, not an escaped string), and a custom
  serializer (e.g. one that tags `Date`) handles nested values in `d` for free. Defaults:
  `JSON.stringify`/`JSON.parse`; `Date`, `Map`, `Set`, `BigInt` support is v0.3. A value that the
  serializer cannot handle (a `BigInt` with plain JSON, a cycle) throws from `set`: that is a
  programmer error, not an environment failure.
- **TTL.** A number of milliseconds or `<number><s|m|h|d>` (`'15m'`, `'1.5h'`, `'7d'`). Anything
  else, including `0`, negatives, `NaN` and `Infinity`, throws a `TypeError` (again a programmer
  error). An entry is expired once `Date.now() >= e`. Expired entries are removed lazily when read
  (`get`, `has`, `keys`, `update`) and eagerly by `purgeExpired()`.
- **`update`.** Accepts the same `Ttl` as `set` (the spec types `update`'s `ttl` as `number`
  only; widening is backward compatible). Without `ttl` it **keeps the remaining TTL** of the
  current entry, so incrementing a counter does not extend its life; with `ttl` it starts a new
  one. An expired entry reaches `fn` as `undefined`.
- **`undefined`.** `set(key, undefined)` (and an `update` returning `undefined`) removes the key and
  returns `true`: JSON cannot store it and `get` returns `undefined` for a missing key anyway.
- **Corrupt data.** A value that fails `deserialize` or is not an envelope (`v` number, `d`
  present, `e`/`a` numbers if present) is corrupt. `get`, `has` and `update` report
  `StashError('corrupt')` via `onError` and act as if the key were missing; `keys()` and
  `purgeExpired()` skip it silently. Corrupt entries are **not deleted** (they may belong to
  another version of the app and can still be inspected); the next `set` overwrites them and
  `clear()` removes them.
