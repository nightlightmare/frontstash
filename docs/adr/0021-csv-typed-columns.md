# 21. CSV typed columns: numbers and spreadsheet-readable dates

Date: 2026-12-14 · Status: accepted

## Context

§10 asks for typed columns: dates in ISO or by locale, numbers with the locale's decimal
separator. Today a `Date` cell is `toISOString()` (`2024-01-02T03:04:05.000Z`), which Excel and
LibreOffice read as text, and numeric strings from APIs (`"-5"`, `"12.50"`) are guarded and keep
a `.` decimal.

## Decision

- `Column.type?: 'number' | 'date' | 'datetime'`; `CsvOptions.dateFormat?: 'iso' | 'locale'`
  (default `'iso'`); `CsvOptions.timeZone?: string` (IANA, default the runtime's). `format` still
  takes precedence.
- `'number'`: numbers and bigints as before; a non-empty string with a finite `Number()` becomes a
  number (locale decimal, not guarded); anything else is text.
- `'date'` / `'datetime'`: `Date`, epoch ms or a parsable string. `'iso'` → `YYYY-MM-DD` /
  `YYYY-MM-DD HH:mm:ss` (recognised as dates by Excel and LibreOffice in every locale);
  `'locale'` → the `Intl.DateTimeFormat(locale)` numeric short date (plus `HH:mm:ss`). Wall time in
  `timeZone`. Invalid → empty.
- Untyped `Date` cells keep `toISOString()`: no output changes without opting in.
- The same `type` drives cell types in `frontstash/xlsx` (ADR 22).
- The `excel-compat` job checks that typed date cells come back as dates in the ru and en runs.

## Alternatives considered

- Changing the default `Date` rendering: a silent output change for existing users.
- A `'text'` type for leading zeros: needs a `="007"` formula, which the injection guard exists
  to prevent; XLSX solves it.

## Implementation notes (2026-12-14)

Details settled while implementing; the spec (§4.2) is updated to match.

- "Non-empty" for `'number'` means not blank: a whitespace-only string stays text (`Number('  ')`
  is `0`, which would turn blank cells into zeros).
- Wall-time parts come from an `en-GB` `Intl.DateTimeFormat` with `timeZone`: Latin digits, the
  Gregorian calendar and a 00–23 clock by default, so midnight is `00`, never `24`. `'locale'`
  dates use `Intl.DateTimeFormat(locale, { year, month, day: 'numeric' })` as is; a locale with
  other digits or calendar gets them.
- Parts are zero-padded to two digits; years before 1000 are not padded to four (spreadsheets
  have no dates before 1900 anyway). This keeps `frontstash/csv` within its 1.2 kB budget.
- An unknown `timeZone` (or an invalid `locale` with `'locale'`) throws the `Intl` `RangeError`
  when the first date cell is written: a programmer error, like other invalid options.
- Size: `frontstash/csv` is 1.19 kB of its 1.2 kB budget after compacting the existing writer.
  The full `frontstash/download` (which bundles the CSV writer for `downloadCSV`) and the root
  entry have no fixed module budget (ADR 5); their `size-limit` limits move to measured plus a
  margin: 1.4 → 1.7 kB and 3.5 → 3.85 kB.
