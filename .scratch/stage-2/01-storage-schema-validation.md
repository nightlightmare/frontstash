# storage: Standard Schema validation in createStore

Part of #6. Spec: `docs/spec.md` §4.1 "Stage 2 additions"; ADR 16; design log Q15–Q24.

## What to build

Add `schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }` to `StoreOptions`.

- Vendor the `StandardSchemaV1` interface (version 1) into `src/storage/standard-schema.ts`;
  export the type from `frontstash/storage` and the root.
- Validate on every read path (`get`, `has`, `update`'s `prev`, `keys`, subscription values),
  after expiry and migration, in a single exit of `read`. Failure → `StashError('corrupt')` with
  `cause` = issues; entry reads as missing, stays in place; `keys()` skips silently.
- Return the schema's output value; never write it back. Writes are not validated.
- A Promise from `validate` throws `TypeError('[frontstash] async schema: use createAsyncStore')`.
- Infer `S` from `schema` when no type argument is given.
- `StashError` messages drop the repeated code prefix (message = key or storage name).

## Acceptance criteria

- [ ] Unit tests: valid, invalid (corrupt + issues in `cause`), output transforms returned but not
      stored, async schema throws, migrated record validated, keys without schema unchecked,
      `subscribe` delivers the validated value.
- [ ] Type tests (`expectTypeOf`): `S` inferred from a schema map; explicit `S` with a mismatching
      schema fails to compile.
- [ ] Tests use a hand-written Standard Schema object (no Zod/Valibot dependency).
- [ ] Coverage thresholds (90%) pass; `store.ts` and `standard-schema.ts` fully covered.
- [ ] `size-limit`: `frontstash/storage` stays ≤ **2.2 kB** (do not raise it; find savings, see
      ADR 16). Root limit adjusted to measured + margin.
- [ ] README: `schema` option row and an example with Zod; note "validated on read only".
- [ ] Changeset (`minor`).

Dependencies: none.
