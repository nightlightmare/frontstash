// Fixture and checks for the LibreOffice Excel-compatibility job (docs/spec.md §6.4, ADR 14).
// Pure helpers: `run.mjs` does the file and process work, unit tests cover these.
import * as XLSX from 'xlsx'

/** Excel locales to mimic: CSV locale for frontstash, LibreOffice language (Windows LCID). */
export const CASES = [
  { name: 'ru', locale: 'ru-RU', delimiter: ';', language: 1049 },
  { name: 'en', locale: 'en-US', delimiter: ',', language: 1033 },
]

/** Typed date cells are written as wall time in this zone, so the expected serials are fixed. */
export const timeZone = 'UTC'

/**
 * Cyrillic and umlauts, numbers with decimals, negatives, formulas (one with quotes and a comma),
 * a phone, quotes and line breaks, and typed date / datetime cells from a `Date`, a date string and
 * epoch milliseconds.
 */
export const rows = [
  {
    id: 1,
    name: 'Иван Петров',
    total: 1.5,
    formula: '=SUM(A1:A2)',
    note: 'Ёлка; "кавычки", запятая',
    date: new Date(Date.UTC(2024, 0, 2, 23, 30, 5)),
    datetime: new Date(Date.UTC(2024, 0, 2, 23, 30, 5, 678)),
  },
  {
    id: 2,
    name: 'Мария-Анна Ёлкина',
    total: -2.25,
    formula: '+7 999 123-45-67',
    note: 'строка 1\nстрока 2',
    date: '2024-12-31T10:00:00Z',
    datetime: Date.UTC(1999, 11, 31, 0, 0, 59),
  },
  {
    // The demo site's CSV page shows this cell (docs/design/promo.md Q9): a harmless link that
    // Excel would run as a formula, with quotes and a comma inside.
    id: 3,
    name: 'Jürgen Müller',
    total: 1234.5,
    formula: '=HYPERLINK("https://example.com","Click me")',
    note: 'Grüße',
    date: new Date(Date.UTC(2025, 1, 28)),
    datetime: new Date(Date.UTC(2025, 1, 28, 12, 0, 0)),
  },
]

export const columns = [
  { key: 'id', header: 'ID' },
  { key: 'name', header: 'Имя' },
  { key: 'total', header: 'Сумма' },
  { key: 'formula', header: 'Формула' },
  { key: 'note', header: 'Заметка' },
  { key: 'date', header: 'Дата', type: 'date' },
  { key: 'datetime', header: 'Дата и время', type: 'datetime' },
]

/** The spreadsheet serial (days since 1899-12-30) of `value`'s UTC wall time, per column type. */
const serial = (value, type) => {
  const ms = Math.floor(+new Date(value) / 1000) * 1000
  return (type === 'date' ? Math.floor(ms / 864e5) * 864e5 : ms) / 864e5 + 25569
}

/**
 * LibreOffice CSV import filter options that behave like Excel opening the file in `c`'s locale.
 * Tokens: separator, text delimiter `"`, charset UTF-8 (76), start at line 1, default column
 * formats, language, quoted fields not forced to text, detect special numbers (dates), four
 * export-only tokens, evaluate formulas (Excel does; this is what makes injection visible).
 */
export const filterOptions = (c) =>
  `CSV:${c.delimiter.charCodeAt(0)},34,76,1,,${c.language},false,true,false,false,false,-1,true`

/** The fixture's sheet name in the `toXLSX` run (Cyrillic, to check the workbook part). */
export const sheetName = 'Отчёт'

/**
 * LibreOffice CSV export options for the `toXLSX` run (XLSX → CSV): `,`, `"`, UTF-8, language
 * en-US, text not force-quoted, values as entered rather than as shown, so dates keep their year
 * and seconds whatever display format the built-in formats 14 and 22 map to.
 */
export const xlsxExportOptions = 'Text - txt - csv (StarCalc):44,34,76,1,,1033,false,false,false'

/**
 * Import options to read that CSV back (CSV → XLSX): like the `en` case, but formulas are not
 * evaluated, since the CSV now holds the formula-looking text unguarded on purpose.
 */
export const xlsxImportOptions = 'CSV:44,34,76,1,,1033,false,true,false,false,false,-1,false'

/**
 * Problems in the CSV LibreOffice wrote from the `toXLSX` workbook: every formula-looking text
 * must be there verbatim, or quoted with its `"` doubled (an evaluated formula would leave its
 * result instead).
 */
export const checkXlsxCsv = (csv) =>
  rows
    .filter((r) => !csv.includes(r.formula) && !csv.includes(r.formula.replaceAll('"', '""')))
    .map((r) => `${JSON.stringify(r.formula)} did not stay text`)

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** Problems found in the converted workbook; empty when it matches the fixture. */
export const checkWorkbook = (data) => {
  // LibreOffice names the sheet after the CSV file; there is only one.
  // `cellNF` keeps number formats, which tell a date cell from a plain number.
  const wb = XLSX.read(data, { type: 'buffer', cellNF: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const errors = []
  const range = XLSX.utils.decode_range(sheet['!ref'] ?? 'A1')
  const cols = range.e.c + 1
  if (cols !== columns.length) errors.push(`expected ${columns.length} columns, got ${cols}`)
  const rowCount = range.e.r + 1
  if (rowCount !== rows.length + 1) errors.push(`expected ${rows.length + 1} rows, got ${rowCount}`)

  const expected = [columns.map((c) => c.header), ...rows.map((r) => columns.map((c) => r[c.key]))]
  expected.forEach((line, r) =>
    line.forEach((want, c) => {
      const ref = `${letters[c]}${r + 1}`
      const cell = sheet[ref]
      const type = r > 0 && columns[c].type
      if (cell?.f !== undefined) {
        errors.push(`${ref}: expected text, got formula =${cell.f}`)
      } else if (type) {
        // Without `cellDates`, SheetJS reads a date as a serial number with a date format.
        const days = serial(want, type)
        const isDate = cell?.t === 'n' && XLSX.SSF.is_date(cell.z ?? 'General')
        if (!isDate || Math.abs(cell.v - days) > 1e-6)
          errors.push(
            `${ref}: expected ${type} ${XLSX.SSF.format('yyyy-mm-dd hh:mm:ss', days)}, got ${JSON.stringify(cell?.w ?? cell?.v)}`,
          )
      } else if (typeof want === 'number') {
        if (cell?.t !== 'n' || cell.v !== want)
          errors.push(`${ref}: expected number ${want}, got ${JSON.stringify(cell?.v)}`)
      } else {
        // A guarded cell may keep its `'` (LibreOffice) or hide it (Excel); both are text.
        const got = cell?.t === 's' ? String(cell.v).replace(/^'(?=[=+\-@\t\r])/, '') : undefined
        if (got !== want)
          errors.push(`${ref}: expected ${JSON.stringify(want)}, got ${JSON.stringify(cell?.v)}`)
      }
    }),
  )
  return errors
}
