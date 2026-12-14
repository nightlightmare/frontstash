# 16. Storage: Standard Schema validation on read

Date: 2026-12-14 · Status: accepted

## Context

`docs/spec.md` §10 asks for validation through Standard Schema (`schema: { theme: z.enum([...]) }`)
where invalid data counts as corrupted. The spec leaves open when values are validated, what the
store returns, how async validators fit a synchronous store, whether we depend on
`@standard-schema/spec`, and how the feature fits the 2.2 kB `createStore` budget (ADR 13), which
had 50 B of headroom.

## Decision

- **Option:** `schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }`, per key; keys
  without a schema are not checked. `S` is inferred from `schema` when no type argument is given.
- **Types are vendored**: `StandardSchemaV1` (version 1) is copied into
  `src/storage/standard-schema.ts` and exported as a type. No dependency, not even for types.
- **Read side only.** Every read path (`get`, `has`, `update`'s `prev`, `keys`, subscription
  values) validates after expiry and migration. Writes are not validated.
- **Failure = corrupt.** `onError(StashError('corrupt'))` with `cause` set to the issues; the entry
  reads as missing and stays in place (ADR 6).
- **Output.** The schema's output value is returned (defaults and coercions apply) and never
  written back.
- **Async validators** in `createStore` throw a `TypeError` (programmer error);
  `createAsyncStore` awaits them. A throwing `validate` is not caught.
- **Budget.** The 2.2 kB limit stays. A prototype measured +73 B, and 2203 B after folding the
  check into one exit of `read` and dropping the code repeated in `StashError` messages (the
  message becomes the key or storage name; `code` is unchanged). The implementation must find the
  remaining bytes in `store.ts`.

## Alternatives considered

- Validating on write: doubles the work for data TypeScript already checked.
- Raising the budget to 2.3 kB: breaks spec §5 and ADR 13's "savings or a split" rule.
- A `withSchema(store)` wrapper: cannot see migrated records and changes the spec's API.

## Consequences

`StashError.message` no longer starts with the code. Code that parsed messages instead of reading
`code` breaks; the docs always said to branch on `code`.
