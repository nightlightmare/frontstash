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
