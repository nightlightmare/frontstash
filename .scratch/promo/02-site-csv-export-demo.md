# site: CSV export demo, naive CSV vs frontstash with an Excel preview

Spec: `docs/spec.md` §4.2, §10 stage 4. ADRs 14, 24, 28. Design log Q9–Q12.

## What to build

On the home page (`/frontstash/` and `/frontstash/ru/`):

- `site/src/data.ts`: the orders table of Q9 (Cyrillic and German names, decimal totals, a
  negative number, a date, a note with a comma, a quote and a line break, and
  `=HYPERLINK("https://example.com","Click me")`), shown as an HTML table.
- The naive exporter `rows.map(r => r.join(',')).join('\n')` in `site/src/naive.ts`, shown
  verbatim on the page, downloaded as `orders-naive.csv` without a BOM.
- "Download with frontstash": `downloadCSV` with typed columns, `delimiter: 'auto'` and the
  chosen locale, as `orders-frontstash.csv`.
- A locale select (en-US, de-DE, ru-RU; default from the page language) driving the export and
  the preview.
- "What Excel will roughly show" (Q11): for both files, a grid computed by `parseCSV` with the
  encoding and delimiter Excel would assume for the locale (no BOM → `windows-1252` for en/de,
  `windows-1251` for ru; the locale's list separator), formula cells labelled "runs as a
  formula", headed as an approximation with a link to `docs/adr/0014-excel-compatibility-check.md`.
  Differences are stated in text, not colour alone; the grid is an accessible table in an
  `aria-live="polite"` region.
- Numbered instructions to open both files in Excel for Windows and Excel for Mac (en and ru), a
  note on the Windows list separator, and a short explanation of the BOM, the delimiter and
  formula injection (OWASP link). Windows-1251 is explained and linked to the Import page.
- `scripts/excel-compat/cases.mjs`: add the `=HYPERLINK(...)` value to the fixture so CI proves
  it stays text in both locale runs and in XLSX.

## Acceptance criteria

- [ ] Unit tests (`test/site/csv.test.ts`): the naive exporter's output for the fixture (no BOM,
      broken columns on the note), the preview's encoding/delimiter choice per locale, the
      HYPERLINK cell marked as a formula in the naive grid only.
- [ ] `e2e-site/csv.spec.ts`: both buttons download; naive file has no BOM and uses `,`;
      frontstash file starts with `EF BB BF` and uses `;` for ru-RU and de-DE, `,` for en-US; the
      HYPERLINK cell is `'=HYPERLINK(...)` quoted in the frontstash file. Axe passes.
- [ ] `pnpm compat:excel` passes with the new fixture value (CI `excel-compat` job).
- [ ] Docs: none beyond the page; no changeset.
- [ ] Needs: maintainer (optional) — screenshots of both files opened in Excel 365 (ru-RU) for
      the page, saved under `site/public/img/` as PNG ≤ 200 KB each; the implementer adds them
      with alt text if provided.

Depends on 01.
