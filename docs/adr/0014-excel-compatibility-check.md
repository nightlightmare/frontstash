# 14. Excel compatibility check: LibreOffice in CI, real apps by hand

Date: 2026-12-14 · Status: accepted

## Context

`docs/spec.md` §6.4 asks CI to convert the generated CSV to XLSX with LibreOffice headless "with
filter options mimicking the Russian locale" and read it back with SheetJS, checking the column
count, Cyrillic and that `=SUM(...)` stayed text. It leaves open the exact filter options, which
fixture to use, where SheetJS comes from and how to tell a passing check from one that cannot fail.

## Decision

- **Fixture**: two rows written by the built `dist/csv.js` with default options (BOM, auto
  delimiter, auto decimal separator, injection guard): Cyrillic text, a decimal and a negative
  number, `=SUM(A1:A2)`, a phone `+7 …`, a cell with `;`, `,` and quotes, and a line break.
  It lives in `scripts/excel-compat/cases.mjs` and doubles as the file set for the
  [manual checklist](../excel-checklist.md).
- **Locales**: `ru-RU` (delimiter `;`, LibreOffice language 1049) and `en-US` (`,`, 1033). The
  spec asks for Russian; English costs one more conversion and covers the other convention.
- **Filter options** (`CSV:<sep>,34,76,1,,<lang>,false,true,false,false,false,-1,true`): UTF-8,
  the locale's separator, "quoted field as text" off and "detect special numbers" on, as Excel
  parses quoted numbers and dates, and **"evaluate formulas" on**, because Excel evaluates
  formulas in CSV. Without it every cell is text and the formula check could not fail.
- **Checks** (`checkWorkbook`): 5 columns, 3 rows, every header and text cell equal to the
  fixture, numbers are numeric cells with the right value (this checks the decimal separator),
  and no cell has a formula. A guarded cell may keep its `'` (LibreOffice shows it) or not
  (Excel hides it); both count as text.
- **Negative control**: the same fixture with `injectionGuard: false` must come back with a
  formula in `D2`. If LibreOffice stops evaluating formulas, the job fails instead of passing
  vacuously.
- **SheetJS** comes from the SheetJS CDN tarball (`xlsx@0.20.3`) as a devDependency. The `xlsx`
  package on the npm registry is frozen at 0.18.5 with known advisories.
- **LibreOffice** comes from Ubuntu's `libreoffice-calc` apt package in a separate `excel-compat`
  job; it is too heavy for the main job and not needed by contributors. `SOFFICE` overrides the
  binary. Unit tests cover the checker with SheetJS-built workbooks, so it is tested without
  LibreOffice too. The job uploads the CSV and XLSX files as an artifact.
- **Real applications** (Excel 365 Windows RU/EN, Excel for Mac, Numbers, Google Sheets) are
  checked by hand before major releases with `docs/excel-checklist.md`.

## Consequences

LibreOffice is an approximation: it shares Excel's CSV conventions but not its code. A pass means
the CSV is well-formed for the locale and the guard holds against a formula-evaluating importer;
Excel-specific behaviour (BOM sniffing, the list separator from Windows regional settings) is only
covered by the manual checklist. An Ubuntu LibreOffice update that changes CSV import can break
the job without a frontstash change; the uploaded files help to tell the two apart.
