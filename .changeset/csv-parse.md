---
'frontstash': minor
---

CSV: new `parseCSV(input, opts?)` in `frontstash/csv` (and the root) for importing files from
Excel and 1C. It takes a string or bytes (`await file.arrayBuffer()`), detects the encoding (BOM,
UTF-8, then `windows-1251` or `windows-1252`) and the delimiter (`;` `,` tab `|`), parses leniently
like Excel and returns `{ rows, headers, delimiter, encoding }`. Rows are objects keyed by the
header line, or `string[][]` with `header: false`. Explicit `delimiter` and any `TextDecoder`
`encoding` label are accepted. About 0.9 kB min+gzip when imported alone.
