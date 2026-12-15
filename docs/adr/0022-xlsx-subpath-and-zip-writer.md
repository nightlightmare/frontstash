# 22. `frontstash/xlsx` and the shared ZIP writer

Date: 2026-12-14 · Status: accepted; extends [ADR 5](0005-package-layout-and-size-budgets.md)

## Context

§10 asks for dependency-free XLSX export, "a minimal SpreadsheetML generator, data and basic cell
types only", as a separate subpath so the rest does not bloat, and for `downloadZip` with a minimal
ZIP generator. Both need a ZIP container.

## Decision

- New subpath `frontstash/xlsx` with `toXLSX(rows, opts?): Promise<Blob>` and
  `downloadXLSX(rows, filename, opts?): Promise<void>`. **The root entry does not re-export it**
  (an exception to ADR 5), since CommonJS consumers of the root would load it.
- Options: `columns` (the CSV `Column<R>`, incl. `type`), `header`, `sheetName` (`'Sheet1'`,
  `[]:*?/\` replaced, ≤ 31 chars), `timeZone`, `compress` (`true`), `signal`.
- Parts: content types, package and workbook rels, `workbook.xml`, `styles.xml`, one worksheet.
  Inline strings (never formulas, so no injection guard), plain numbers, `t="b"` booleans, dates as
  1900-system serials styled with built-in formats 14 and 22 (shown in the user's locale). Empty,
  `NaN` and `±Infinity` → no cell.
- XML: escape `&<>"`, drop characters XML 1.0 forbids, escape literal `_xHHHH_` as `_x005F_xHHHH_`,
  `xml:space="preserve"` for edge spaces. Over 1 048 576 rows, 16 384 columns or 32 767 characters
  in a cell → `RangeError`.
- **ZIP writer** (`src/shared/zip.ts`, internal): UTF-8 names, CRC-32 with a lazy table,
  `deflate-raw` via `CompressionStream` when available and smaller, otherwise stored; no ZIP64
  (> 65 535 entries or 4 GiB → `RangeError`). Used by `toXLSX` and `toZip`.

## Alternatives considered

- Shared strings: smaller files with repeated text, but a second pass and more code.
- Synchronous stored-only output: simpler, but files ~10× larger.

## Implementation notes (2026-12-15)

Details settled while implementing `toXLSX`; the spec (§4.4) is updated to match.

- **Dates** use the wall time of the typed CSV columns (ADR 21), whole seconds, so a `Date` in a
  `'datetime'` column has the same value in CSV and XLSX. Serials count days since 1899-12-30;
  before 1 March 1900 they are one less, because Excel's 1900 system counts a 29 February 1900
  that never was. `'date'` columns write whole days.
- **Outside Excel's range** (before 1900-01-01 or after 9999-12-31) a date cannot be a serial;
  it is written as text, `YYYY-MM-DD[ HH:mm:ss]`, rather than dropped (silently losing data is
  worse) or written as a negative number Excel shows as `####`.
- **Empty strings** write no cell, like `null`: an empty inline string is invisible in every
  reader and only makes the file larger.
- **Carriage returns** are written as `&#13;`; XML parsers turn a literal CR (and CRLF) into LF.
  A lone CR survives in SheetJS; CRLF still reads back as LF there, as Excel stores line breaks.
- **Sheet names**: characters XML 1.0 forbids are dropped first, the name is cut to 31
  characters, then `[]:*?/\` and a leading or trailing `'` (which Excel also rejects) become `_`;
  an empty result falls back to `Sheet1`.
- **Rows without cells** (every value empty) are left out; the following rows keep their numbers.
- **Abort**: `signal` is checked before the first row, after every 1 000 sheet rows (the header
  counts) and by the ZIP writer.
- **Character limit** is counted after dropping forbidden characters, in UTF-16 code units, as
  Excel counts them.
- **Size**: `{ toXLSX }` measures 2.71 kB, over the 2.2 kB budget; see
  [ADR 27](0027-xlsx-size-budget.md).
