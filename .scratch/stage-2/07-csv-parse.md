# csv: parseCSV with delimiter and encoding detection (incl. windows-1251)

Part of #6. Spec: `docs/spec.md` §4.2 "Stage 2 additions"; ADR 20; design log Q46–Q50.

## What to build

`parseCSV(input, opts?)` in `src/csv/parse.ts`, exported from `frontstash/csv` and the root, with
the `ParseOptions`/`ParseResult` types and the two overloads from the spec.

- Encoding (byte input): BOM → strict UTF-8 → windows-1251 if `0xC0–0xFF` bytes ≥ 30% of letter
  bytes, else windows-1252. Explicit labels go straight to `TextDecoder`. BOM stripped from
  strings too.
- Delimiter `'auto'` per the spec's consistency rule over the first 10 records / 64 KiB.
- Lenient RFC 4180 parsing per spec (lone `\r`, stray quotes, unterminated quote, empty lines
  skipped, no trimming, `'` kept); object mapping (missing `''`, extra ignored, duplicate header
  last wins). `TypeError` for other input types.

## Acceptance criteria

- [ ] Unit tests for every rule above, including UTF-16LE/BE BOM files, a 1C-style windows-1251
      `;` file and a French windows-1252 file (small fixtures under `test/csv/fixtures/`, made
      up, no real customer data), `header: false`, explicit labels, unknown label `RangeError`.
- [ ] Property tests: `parseCSV(toCSV(rows, { injectionGuard: false, … }))` returns `rows` for any
      strings, every delimiter, `eol` and `bom`; Cyrillic text encoded to windows-1251 (encoder
      table built in the test from `TextDecoder`) is detected and decoded exactly; agreement with
      `papaparse` on generated well-formed CSV.
- [ ] Smoke (`scripts/smoke.mjs`): decode a windows-1251 sample in Node 20, Bun, Deno.
- [ ] Coverage thresholds pass; `parse.ts` fully covered.
- [ ] `size-limit` entry `frontstash/csv { parseCSV }` ≤ **1.0 kB**; `toCSV` typical import
      unchanged; full subpath and root at measured + margin.
- [ ] README: "Import CSV from Excel and 1C" section with a `<input type=file>` example, the
      detection rules in one paragraph, the result shape; npm keyword `csv-parser`.
- [ ] Changeset (`minor`).

Dependencies: none.
