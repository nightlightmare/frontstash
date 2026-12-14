# 20. `parseCSV`: delimiter and encoding detection, lenient parsing

Date: 2026-12-14 · Status: accepted

## Context

§10 asks for a parser with delimiter and encoding auto-detection, including windows-1251, for
files from 1C and old Excel. Detection rules become user-visible behaviour that is hard to change.

## Decision

- `parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts?)` returns
  `{ rows, headers, delimiter, encoding }`; `header: true` (default) gives objects, `false` gives
  `string[][]`. Synchronous.
- **Delimiter** (`'auto'` default; `,` `;` `\t` `|`): per candidate, occurrences outside quotes per
  record over the first 10 records (≤ 64 KiB); the candidate with a non-zero count equal on the
  most records wins, then the higher count, then the order `;` `,` `\t` `|`; otherwise `,`.
- **Encoding** (`'auto'` default, or any `TextDecoder` label): BOM (UTF-8, UTF-16LE/BE) → strict
  UTF-8 → `windows-1251` when bytes `0xC0–0xFF` are at least 30% of letters, else
  `windows-1252`. The BOM is stripped, also from string input.
- **Lenient parsing** like Excel: RFC 4180 quotes, `\r\n`/`\n`/`\r` breaks, stray quotes are
  literal, an unterminated quote runs to the end, empty lines skipped, no trimming, no type
  conversion, the injection-guard `'` kept. Objects: missing cells `''`, extra cells ignored,
  duplicate headers last-wins. Content never throws.

## Alternatives considered

- Locale-based fallback encoding: a German user importing a 1C file would get mojibake.
- Strict parsing with errors: users cannot fix the files they are sent.
- Removing the `'` guard: indistinguishable from real values that start with `'`.

## Implementation notes

Clarifications made while implementing, all within the decision above:

- "Outside quotes" for delimiter detection: a quote opens a quoted section only at the start of
  input or right after a candidate delimiter or line break, the same rule the parser uses, so a
  stray quote (`1/2" pipe`) does not hide the rest of the line.
- Invalid UTF-8 without any byte `0xC0–0xFF` (so no 30% to speak of) is `windows-1252`.
- `encoding` in the result is the decoder's canonical name (`TextDecoder#encoding`), so an
  explicit `'cp1251'` reports `'windows-1251'` and `'latin1'` reports `'windows-1252'`.

## Size note (merging after typed columns and `cookieStorage`)

On top of typed CSV columns (ADR 21) and `cookieStorage` (ADR 19), the full `frontstash/csv`
subpath measures 2.01 kB and the root 4.94 kB, so their limits are 2.1 kB and 5.05 kB. The writer
and `{ parseCSV }` entries keep their own limits.
