# Manual spreadsheet compatibility checklist

Run before every major release (`docs/spec.md` §6.4). CI only approximates Excel with LibreOffice
(`excel-compat` job, [ADR 14](adr/0014-excel-compatibility-check.md)); this checklist covers the
real applications. Copy the result table into the release PR.

## 1. Prepare the files

```bash
pnpm compat:excel excel-compat-out --csv-only
```

This builds the package and writes, with the built `frontstash/csv`, default options and
`timeZone: 'UTC'`:

| File              | Written as for                | Delimiter | Numbers             |
| ----------------- | ----------------------------- | --------- | ------------------- |
| `ru.csv`          | `ru-RU` (any `,` locale)      | `;`       | `1,5`, `-2,25`      |
| `en.csv`          | `en-US` (any `.` locale)      | `,`       | `1.5`, `-2.25`      |
| `*-unguarded.csv` | same, `injectionGuard: false` | —         | for comparison only |

Each has a header and two rows: `ID`, `Имя` (Cyrillic name), `Сумма` (a decimal and a negative
number), `Формула` (`=SUM(A1:A2)` and the phone `+7 999 123-45-67`), `Заметка` (a cell with
`;`, `,` and quotes, and a cell with a line break), `Дата` (a typed `date` column:
`2024-01-02`, `2024-12-31`) and `Дата и время` (a typed `datetime` column:
`2024-01-02 23:30:05`, `1999-12-31 00:00:59`).

Also download a file from a browser once (for example the "Download CSV" button of an
[example](../examples/README.md)) to check the file name and that the browser keeps the BOM.

## 2. Open the files

Open each file the way users do: double-click (or "Open with") for desktop apps, import for
Google Sheets. Do not use an import wizard where users would not.

| #   | Application                                                             | System locale / settings                      | File     |
| --- | ----------------------------------------------------------------------- | --------------------------------------------- | -------- |
| 1   | Excel 365, Windows                                                      | Russian (decimal `,`, list `;`)               | `ru.csv` |
| 2   | Excel 365, Windows                                                      | English (US)                                  | `en.csv` |
| 3   | Excel for Mac                                                           | Russian, then English (US)                    | matching |
| 4   | Numbers (macOS)                                                         | Russian, then English (US)                    | matching |
| 5   | Google Sheets: File → Import → Upload, separator "Detect automatically" | spreadsheet locale Russia, then United States | matching |

## 3. Check each file

- [ ] 7 columns and 3 rows; the line break stays inside one cell.
- [ ] Cyrillic is readable in the header and the cells (no `Ð˜Ð²Ð°Ð½`-style mojibake).
- [ ] `Сумма` holds numbers: `1,5` / `1.5` and `-2,25` / `-2.25` align right and `SUM` over the
      column gives `-0,75` / `-0.75`.
- [ ] `Формула` shows `=SUM(A1:A2)` and `+7 999 123-45-67` as text; nothing is evaluated.
      A visible leading `'` is acceptable (some apps show the guard), an error or a number is not.
- [ ] `Дата` and `Дата и время` hold dates, not text: they align right, are shown in the app's
      date format (or as written) and sort by date; `=F2+1` gives the next day.
- [ ] `Заметка` keeps `Ёлка; "кавычки", запятая` in one cell, with the quotes.
- [ ] For comparison, the `*-unguarded.csv` file of the same locale does evaluate `=SUM(A1:A2)`
      (or shows an error) in Excel; if it does not, the application ignores formulas in CSV and
      the guard check above proves nothing there.

Expected and not a failure: a file written for the other decimal convention (`ru.csv` in an
English Excel) lands in one column. That is why the default delimiter follows the user's locale
([ADR 1](adr/0001-csv-locale-defaults.md)).

## 4. Record the result

```markdown
| App | Locale | Version | Columns | Cyrillic | Numbers | Formula as text | Typed dates | Notes |
| --- | ------ | ------- | ------- | -------- | ------- | --------------- | ----------- | ----- |
```

Open an issue for every failure before releasing.
