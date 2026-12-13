# 10. Storage default serializer: JSON with tagged values

Date: 2026-12-13 · Status: accepted; extends [ADR 6](0006-storage-v0.2-scope-and-envelope.md)

## Context

§4.1 and §5 ask for a default serializer that is "JSON with `Date`, `Map`, `Set`, `BigInt` and
`undefined` in objects" (`src/shared/serialize.ts`). The spec does not define the wire format,
how it stays readable for data written by v0.2 (plain `JSON.stringify`), or what happens to
values JSON cannot represent at all.

## Decision

- **Scope.** The default `serialize`/`deserialize` still work on the whole envelope (ADR 6).
  They are internal: not exported, since §4 does not list them.
- **Plain JSON stays plain.** A value made only of JSON types is written exactly as
  `JSON.stringify` writes it, so v0.2 data reads unchanged and the stored text stays readable.
- **Tagged strings.** Other values become a JSON string starting with NUL (`\0`) and a type
  letter:

  | Value                                     | Stored as                                                      |
  | ----------------------------------------- | -------------------------------------------------------------- |
  | `BigInt`                                  | `"\0B<digits>"`                                                |
  | `Date`                                    | `"\0D<ms since epoch>"` (an invalid date round-trips as `NaN`) |
  | `undefined` (object property, array item) | `"\0u"`                                                        |
  | `Map`                                     | `"\0M"` + serialized `[[key, value], …]`                       |
  | `Set`                                     | `"\0S"` + serialized `[value, …]`                              |
  | a string starting with `\0`               | `"\0s"` + the string (escape)                                  |

  Map and Set nest their own serialized text instead of a tagged array: a tagged array needs extra
  bookkeeping to tell its tag from user data, which costs more bytes than the nested escaping.
  Map keys and Set members may be any supported value.

- **`undefined` keeps its key.** `{ a: undefined }` reads back with `'a' in value`; decoding walks
  the parsed tree instead of using a `JSON.parse` reviver, which would delete such keys.
- **Like JSON otherwise.** `toJSON` is honoured, functions and symbols are dropped, `NaN` and
  `±Infinity` become `null`, `-0` becomes `0`, class instances become plain objects, cycles throw
  a `TypeError` from `set` (a programmer error, as in ADR 6).
- **`__proto__`** keys stay own data properties when decoding; nothing touches prototypes.

## Consequences

- A v0.2 record whose data contains a string starting with `\0` is misread (the escape did not
  exist then). Such strings are practically absent from real data.
- Stored Maps and Sets are harder to read in devtools, because their content is escaped JSON.
