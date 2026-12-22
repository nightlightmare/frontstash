// Unit tests for the LibreOffice Excel-compatibility check (docs/spec.md §6.4, ADR 14).
// LibreOffice only runs in CI; here its XLSX output is simulated with SheetJS.
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { toCSV } from '../src/csv'
import { toXLSX } from '../src/xlsx'
import {
  CASES,
  checkWorkbook,
  checkXlsxCsv,
  columns,
  filterOptions,
  rows,
  sheetName,
  timeZone,
  xlsxExportOptions,
  xlsxImportOptions,
  type CompatCase,
} from '../scripts/excel-compat/cases.mjs'

const ru = CASES.find((c) => c.name === 'ru') as CompatCase
const en = CASES.find((c) => c.name === 'en') as CompatCase

/** Days since 1899-12-30 for a UTC wall time, as spreadsheets store dates. */
const serial = (y: number, m: number, d: number, h = 0, mi = 0, s = 0): number =>
  Date.UTC(y, m - 1, d, h, mi, s) / 864e5 + 25569

/** The typed date cells of the fixture, as LibreOffice stores them: numbers with a date format. */
const dates = [
  [serial(2024, 1, 2), serial(2024, 1, 2, 23, 30, 5)],
  [serial(2024, 12, 31), serial(1999, 12, 31, 0, 0, 59)],
  [serial(2025, 2, 28), serial(2025, 2, 28, 12)],
]
const dateCell = (v: number) => ({ t: 'n', v, z: 'YYYY-MM-DD HH:MM:SS' })

/** An XLSX file as LibreOffice should produce it from the fixture: one typed cell per field. */
const goodSheet = (): unknown[][] => [
  columns.map((c) => c.header),
  ...rows.map((r, i) => [r.id, r.name, r.total, r.formula, r.note, ...dates[i]!]),
]

/** Patches the date cells (F2:G4) to date-formatted numbers, like LibreOffice writes them. */
const withDates = (ws: XLSX.WorkSheet): void => {
  dates.forEach((line, r) =>
    line.forEach((v, c) => {
      ws[`${'FG'[c]}${r + 2}`] = dateCell(v)
    }),
  )
}

const xlsx = (aoa: unknown[][], patch?: (ws: XLSX.WorkSheet) => void): Uint8Array => {
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  if (aoa[0]!.length === columns.length) withDates(ws)
  patch?.(ws)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Uint8Array
}

describe('excel-compat cases', () => {
  it('covers the Russian and English Excel locales', () => {
    expect(ru).toMatchObject({ locale: 'ru-RU', delimiter: ';', language: 1049 })
    expect(en).toMatchObject({ locale: 'en-US', delimiter: ',', language: 1033 })
  })

  it('renders the fixture with the locale defaults of frontstash/csv', () => {
    const csv = toCSV(rows, { columns, locale: ru.locale })
    expect(csv.startsWith('﻿ID;')).toBe(true)
    expect(csv).toContain(';1,5;')
    expect(csv).toContain(";'=SUM(A1:A2);")
    expect(csv).toContain(`;"'=HYPERLINK(""https://example.com"",""Click me"")";`)
    expect(toCSV(rows, { columns, locale: en.locale })).toContain(',1.5,')
  })

  it('writes the typed date columns as ISO dates in the fixed time zone', () => {
    const csv = toCSV(rows, { columns, locale: ru.locale, timeZone })
    expect(csv).toContain(';2024-01-02;2024-01-02 23:30:05\r\n')
    expect(csv).toContain(';2024-12-31;1999-12-31 00:00:59\r\n')
    expect(csv.endsWith(';2025-02-28;2025-02-28 12:00:00')).toBe(true)
  })

  it('builds LibreOffice CSV filter options that mimic Excel in that locale', () => {
    // separator, text delimiter ", UTF-8, first line 1, no column formats, language,
    // quoted as text off, detect special numbers on, (export-only tokens), evaluate formulas on.
    expect(filterOptions(ru)).toBe('CSV:59,34,76,1,,1049,false,true,false,false,false,-1,true')
    expect(filterOptions(en)).toBe('CSV:44,34,76,1,,1033,false,true,false,false,false,-1,true')
  })
})

describe('checkWorkbook', () => {
  it('accepts a workbook with typed cells, Cyrillic and the formula kept as text', () => {
    expect(checkWorkbook(xlsx(goodSheet()))).toEqual([])
  })

  it('accepts the guarded formula with or without the visible apostrophe', () => {
    const aoa = goodSheet()
    ;(aoa[1] as unknown[])[3] = "'=SUM(A1:A2)"
    expect(checkWorkbook(xlsx(aoa))).toEqual([])
  })

  it('reports a formula that was evaluated', () => {
    const errors = checkWorkbook(
      xlsx(goodSheet(), (ws) => {
        ws['D2'] = { t: 'n', v: 3, f: 'SUM(A1:A2)' }
      }),
    )
    expect(errors).toEqual([expect.stringMatching(/D2: .*formula/)])
  })

  it('reports a wrong column count, e.g. when the delimiter was not recognised', () => {
    const aoa = goodSheet().map((r) => [r.join(';')])
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/7 columns, got 1/))
  })

  it('reports garbled Cyrillic', () => {
    const aoa = goodSheet()
    ;(aoa[1] as unknown[])[1] = 'Ð˜Ð²Ð°Ð½'
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/B2: expected/))
  })

  it('reports a number that was read as text', () => {
    const aoa = goodSheet()
    ;(aoa[1] as unknown[])[2] = '1,5'
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/C2: expected number/))
  })

  it('accepts any date format, e.g. the built-in short date', () => {
    const errors = checkWorkbook(
      xlsx(goodSheet(), (ws) => {
        ws['F2'] = { t: 'n', v: dates[0]![0], z: 'm/d/yy' }
      }),
    )
    expect(errors).toEqual([])
  })

  it('reports a date that was read as text', () => {
    const errors = checkWorkbook(
      xlsx(goodSheet(), (ws) => {
        ws['G2'] = { t: 's', v: '2024-01-02 23:30:05' }
      }),
    )
    expect(errors).toEqual([expect.stringMatching(/G2: expected datetime 2024-01-02 23:30:05/)])
  })

  it('reports a date stored as a plain number or with the wrong value', () => {
    const errors = checkWorkbook(
      xlsx(goodSheet(), (ws) => {
        ws['F2'] = { t: 'n', v: dates[0]![0] }
        ws['G3'] = dateCell(dates[1]![1]! + 1 / 24)
      }),
    )
    expect(errors).toEqual([
      expect.stringMatching(/F2: expected date 2024-01-02 00:00:00/),
      expect.stringMatching(/G3: expected datetime 1999-12-31 00:00:59/),
    ])
  })

  it('reports extra rows, e.g. a line break that split a record', () => {
    const aoa = [...goodSheet(), ['x']]
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/rows/))
  })
})

/** The fixture as the `toXLSX` run writes it. */
const book = async () =>
  new Uint8Array(await (await toXLSX(rows, { columns, timeZone, sheetName })).arrayBuffer())

describe('excel-compat: the toXLSX run', () => {
  it('passes checkWorkbook as written: typed cells, dates, formula-looking text as text', async () => {
    const data = await book()
    expect(checkWorkbook(data)).toEqual([])
    expect(XLSX.read(data).SheetNames).toEqual(['Отчёт'])
  })

  it('exports CSV with values as entered and reads it back without evaluating formulas', () => {
    expect(xlsxExportOptions).toBe('Text - txt - csv (StarCalc):44,34,76,1,,1033,false,false,false')
    expect(xlsxImportOptions).toBe('CSV:44,34,76,1,,1033,false,true,false,false,false,-1,false')
  })

  it('accepts a CSV that kept the formula-looking text', async () => {
    // SheetJS stands in for LibreOffice's XLSX → CSV conversion.
    const wb = XLSX.read(await book())
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]!]!)
    expect(checkXlsxCsv(csv)).toEqual([])
  })

  it('reports formula-looking text that was evaluated', () => {
    expect(checkXlsxCsv('ID,Формула\n1,3\n2,+7 999 123-45-67\n3,Click me')).toEqual([
      '"=SUM(A1:A2)" did not stay text',
      '"=HYPERLINK(\\"https://example.com\\",\\"Click me\\")" did not stay text',
    ])
  })

  it('accepts the HYPERLINK text quoted with doubled quotes', () => {
    const csv =
      'ID,Формула\n1,=SUM(A1:A2)\n2,+7 999 123-45-67\n3,"=HYPERLINK(""https://example.com"",""Click me"")"'
    expect(checkXlsxCsv(csv)).toEqual([])
  })
})
