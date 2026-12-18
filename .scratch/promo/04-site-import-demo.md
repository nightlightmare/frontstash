# site: CSV import demo (files from Excel and 1C)

Spec: `docs/spec.md` §4.2 (`parseCSV`). ADRs 20, 28. Design log Q15, Q20.

## What to build

On `/frontstash/import/` and `/frontstash/ru/import/`:

- A labelled `<input type="file" accept=".csv,.txt,text/csv">` and a drop zone that forwards to
  the same handler; files over 20 MB are refused with a message.
- `parseCSV(await file.arrayBuffer())`; show detected `encoding` and `delimiter`, the headers and
  the first 100 rows in an accessible table, a "N more rows" note, in an `aria-live` region.
- Two sample buttons that generate made-up files in the browser and download them: a 1C-style
  `windows-1251` file with `;` and a UTF-8 Excel file with BOM and `,`; and a "Try it here"
  button that feeds each sample straight into the parser.
- `site/src/cp1251.ts`: a Cyrillic → Windows-1251 byte map (А–я, Ё, ё, №, plus ASCII) used only
  for the samples.
- Text: why 1C and old Excel files arrive in Windows-1251 and with `;`, how detection works (link
  to the README section), and the privacy note that the file never leaves the browser.

## Acceptance criteria

- [ ] Unit tests: `cp1251` round-trips every Cyrillic letter through
      `new TextDecoder('windows-1251')`; the generated samples parse to the expected rows.
- [ ] `e2e-site/import.spec.ts`: `setInputFiles` with each generated sample reports
      `windows-1251` + `;` and `utf-8` + `,` and the expected first row; an oversized file shows
      the message; no network request is made. Axe passes.
- [ ] No changeset.

Depends on 01.
