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
