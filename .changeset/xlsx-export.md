---
'frontstash': minor
---

XLSX: new subpath `frontstash/xlsx` with `toXLSX(rows, opts?)` and `downloadXLSX(rows, filename, opts?)`,
dependency-free Excel workbooks (one sheet, data and basic cell types). Strings are inline text
(never formulas), numbers, safe bigints and booleans are typed cells, and `Date` values and typed
`'date'`/`'datetime'` columns become real dates in `timeZone`, shown in the reader's date format.
Takes the CSV `columns` (including `type`), `header`, `sheetName`, `timeZone`, `compress` and
`signal`; rows may be an async iterable. Excel's limits (1 048 576 rows, 16 384 columns, 32 767
characters in a cell) reject with a `RangeError`. `toXLSX` works in any runtime; `downloadXLSX` is
a no-op on the server. Not re-exported from the root entry. About 2.7 kB min+gzip.
