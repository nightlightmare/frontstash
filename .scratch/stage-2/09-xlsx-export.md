# xlsx: frontstash/xlsx with toXLSX and downloadXLSX

Part of #6. Spec: `docs/spec.md` §4.4; ADR 22; design log Q54–Q57.

## What to build

New subpath `frontstash/xlsx` (`src/xlsx/`, tsdown entry `xlsx`, `package.json` `exports`
`./xlsx` with the nested import/require layout of ADR 5). **Not** re-exported from the root.

- `toXLSX(rows, opts?)` → `Promise<Blob>`; `downloadXLSX(rows, filename, opts?)` → `Promise<void>`
  via `downloadFile` with the XLSX MIME (no-op on the server).
- Six parts as in the spec; inline strings; numbers; booleans; dates as 1900-system serials in
  `timeZone` with built-in formats 14/22 (`styles.xml` with exactly those `cellXfs`); `'number'`
  columns coerce numeric strings; JSON for objects; no cell for empty/`NaN`/`±Infinity`.
- XML escaping, forbidden characters dropped, `_xHHHH_` escape, `xml:space="preserve"`.
- `RangeError` beyond 1 048 576 rows, 16 384 columns or 32 767 characters.
- Sheet name sanitizing; `signal` checked between rows (every 1 000) and in the ZIP writer.
- Columns reuse `Column<R>` from `frontstash/csv` (type-only import).

## Acceptance criteria

- [ ] Unit tests: part list and content types, cell XML per type, escaping cases, limits, sheet
      names, async iterables, abort.
- [ ] Property test: random rows (strings incl. control chars and `_x0041_`, numbers, booleans,
      dates) read back with SheetJS (dev dependency already present) give the same values.
- [ ] `excel-compat`: export the fixture with `toXLSX`; LibreOffice converts XLSX → CSV and the
      values, dates and formula-looking text (stays text) are checked.
- [ ] `docs/excel-checklist.md`: XLSX rows for Excel 365, Excel for Mac, Numbers, Google Sheets.
- [ ] `attw`/`publint` pass with the new subpath; SSR test and smoke import `frontstash/xlsx`.
- [ ] Coverage thresholds pass.
- [ ] `size-limit` entries `frontstash/xlsx { toXLSX }` ≤ **2.2 kB** and the full subpath at
      measured + margin; root entry unchanged by this slice.
- [ ] README: "Straight to Excel: XLSX" section, API table row, "not in the root import" note;
      npm keyword `xlsx`.
- [ ] Changeset (`minor`).

Depends on 06 (`Column.type`, date rendering helpers) and 08 (ZIP writer).
