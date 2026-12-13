// Unit tests for the LibreOffice Excel-compatibility check (docs/spec.md §6.4, ADR 14).
// LibreOffice only runs in CI; here its XLSX output is simulated with SheetJS.
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { toCSV } from '../src/csv'
import {
  CASES,
  checkWorkbook,
  columns,
  filterOptions,
  rows,
  type CompatCase,
} from '../scripts/excel-compat/cases.mjs'

const ru = CASES.find((c) => c.name === 'ru') as CompatCase
const en = CASES.find((c) => c.name === 'en') as CompatCase

/** An XLSX file as LibreOffice should produce it from the fixture: one typed cell per field. */
const goodSheet = (): unknown[][] => [
  columns.map((c) => c.header),
  ...rows.map((r) => [r.id, r.name, r.total, r.formula, r.note]),
]

const xlsx = (aoa: unknown[][], patch?: (ws: XLSX.WorkSheet) => void): Uint8Array => {
  const ws = XLSX.utils.aoa_to_sheet(aoa)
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
    expect(toCSV(rows, { columns, locale: en.locale })).toContain(',1.5,')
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
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/5 columns, got 1/))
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

  it('reports extra rows, e.g. a line break that split a record', () => {
    const aoa = [...goodSheet(), ['x']]
    expect(checkWorkbook(xlsx(aoa))).toContainEqual(expect.stringMatching(/rows/))
  })
})
