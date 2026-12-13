# 2. How CSV cells are rendered, quoted and guarded

Date: 2026-12-12 · Status: accepted

## Context

The spec fixes RFC 4180 quoting and the OWASP guard, but not how non-string values are written,
which cells the guard applies to, or line-break and empty-input details.

## Decision

- **Values:** `null`/`undefined` → empty cell; `number`/`bigint` → `String()`; booleans →
  `true`/`false`; valid `Date` → ISO 8601 (`toISOString()`), invalid `Date` → empty; other objects
  and arrays → `JSON.stringify`; anything else → `String()`.
- **Injection guard:** prefixes `'` to cell text starting with `=`, `+`, `-`, `@`, tab or CR.
  It skips cells whose value is a `number` or `bigint` (negatives stay numbers). It applies to the
  output of `format()` (a string, whatever the input was) and to header cells.
- **Quoting (`quote: 'auto'`):** a cell is quoted when it contains the delimiter, `"`, CR or LF,
  or has leading/trailing whitespace (some parsers trim unquoted spaces). `"` is doubled.
  `quote: 'all'` quotes every cell, including empty ones (`""`).
- **Columns:** without `columns`, the keys of the **first** row define the columns; keys that only
  appear in later rows are ignored, missing keys become empty cells. A column with neither `key`
  nor `value` yields empty cells. `value` wins over `key`; `format` receives the resolved value.
- **Line breaks:** lines are joined by `eol`; there is no trailing line break (RFC 4180 allows
  both, and this avoids a phantom empty row in some importers).
- **Empty input:** no rows and no `columns` → just the BOM (or `''`). No rows with `columns` →
  BOM + header line.
- **Streaming:** `toCSVStream` and `toCSV` share one incremental writer, so output is identical by
  construction. The stream pulls one row per chunk, closes the source iterator on cancel and
  errors when the source throws.
