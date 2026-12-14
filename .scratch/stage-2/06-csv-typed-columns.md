# csv: typed columns (numbers, spreadsheet-readable dates)

Part of #6. Spec: `docs/spec.md` §4.2 "Stage 2 additions"; ADR 21; design log Q51–Q53.

## What to build

- `Column.type?: 'number' | 'date' | 'datetime'`, `CsvOptions.dateFormat?: 'iso' | 'locale'`,
  `CsvOptions.timeZone?: string`, in the shared writer (so `toCSV`, `toCSVStream` and
  `downloadCSV` get them). `format` wins over `type`.
- `'number'`: numbers/bigints unchanged; non-empty string with finite `Number()` → that number
  (locale decimal, not guarded); else text.
- Dates in `src/csv/dates.ts`: `Date`, epoch ms or parsable string → wall time in `timeZone` via
  `Intl.DateTimeFormat(…, { timeZone })` parts; `'iso'` → `YYYY-MM-DD` / `YYYY-MM-DD HH:mm:ss`;
  `'locale'` → numeric short date of `locale` (+ ` HH:mm:ss`, 24 h). Invalid → empty.
- Untyped `Date` cells unchanged (`toISOString()`). Export the `Column` type change from the root.

## Acceptance criteria

- [ ] Unit tests: numeric strings (`'-5'` unguarded, `'12.5'` with `,` for `ru-RU`, `''`,
      `'abc'`, `'Infinity'`), `iso` and `locale` for `ru-RU`, `en-US`, `de-DE`, `timeZone: 'UTC'`
      vs `'Asia/Tokyo'` across midnight, invalid dates, `format` precedence, stream = string.
- [ ] Property test: for any `Date` in 1900–2100, the `'iso'` `datetime` cell parsed back in the
      same zone equals the date truncated to seconds.
- [ ] `excel-compat`: add typed `date`/`datetime` columns to `scripts/excel-compat/cases.mjs`; both
      locale runs read them back as dates (SheetJS cell type `d` or a date-formatted number).
- [ ] `docs/excel-checklist.md`: typed dates row.
- [ ] Coverage thresholds pass.
- [ ] `size-limit`: `frontstash/csv` stays ≤ **1.2 kB**; download/root limits at measured + margin.
- [ ] README: typed columns example and option rows; the leading-zeros note pointing to XLSX.
- [ ] Changeset (`minor`).

Dependencies: none.
