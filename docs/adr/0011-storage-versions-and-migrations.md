# 11. Storage versions and migrations

Date: 2026-12-13 · Status: accepted; amends [ADR 6](0006-storage-v0.2-scope-and-envelope.md)

## Context

§4.1 adds `version?: number` and
`migrate?: (old: unknown, fromVersion: number) => Partial<S> | undefined`; §6.1 and issue #3 say
`migrate` runs once per stale record, its result is saved with the new version, `undefined`
deletes the record and a throw reports `onError(migration_failed)` without crashing. The spec
does not say what `old` is, how a `Partial<S>` maps onto a single record, when migrations run,
what happens without `migrate`, or with records from a newer version. The README example
`from === 1 ? { recent: old.history ?? [] } : undefined` reads `old` as an object of store keys.

## Decision

- **Version.** `version` defaults to `1`, the version v0.2 wrote. Every write stamps `v: version`.
- **Stale record:** a live envelope with `v < version`.
- **What `migrate` sees and returns.** For a stale record under key `k`, `migrate` gets
  `{ [k]: oldValue }` and the record's `v`, and returns a **patch** of store keys (`Partial<S>`,
  type-checked against the schema):
  - every key in the patch is written with the current version and the record's remaining TTL;
    a key set to `undefined` is removed;
  - the record itself is removed unless the patch contains `k`, so `{ other: … }` renames it;
  - `undefined` deletes the record;
  - returning `old` unchanged keeps the value and only bumps the version.

  This keeps the spec's `Partial<S>` type honest (a single value of a non-object key such as
  `theme: 'dark'` is not a `Partial<S>`) and makes the README example work for a renamed key.

- **When.** On a store's first use, if `migrate` is set, every stale record of its namespace is
  migrated, so renames happen even if the old key is never read. Stale records that appear later
  (written by a tab still running the old version) are migrated when read. Expired records are
  removed, not migrated. `migrate` is called once per stale record: after it succeeds, the record
  is current.
- **One step.** `migrate` is called once with the record's own `fromVersion`, not once per
  version in between; chaining steps is up to the caller.
- **Without `migrate`** stale records read as missing and are removed when read: bumping
  `version` without `migrate` discards old data.
- **Failure.** If `migrate` throws (or the result cannot be serialized or written), the store
  reports `StashError('migration_failed')` with the error as `cause`, the read acts as missing
  and the record stays in place, so a fixed `migrate` can retry on the next read. Nothing
  throws to the caller.
- **Newer version.** A record with `v > version` (written by a newer tab during a deploy) is
  read like a corrupt entry: reported as `corrupt` by `get`/`has`/`update`, read as missing and
  left alone. It cannot be migrated down, and deleting it would destroy the newer tab's data.
- **No notifications.** Migration writes do not call `subscribe` callbacks in this tab; the
  value a subscriber sees via `get` does not change meaning.
- **Error messages** of every `StashError` are now `"<code>: <key or storage>"`
  (`corrupt: app:theme`); callers branch on `code`.
