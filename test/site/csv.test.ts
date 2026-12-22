// The CSV page's logic (docs/design/promo.md Q9–Q12): the naive exporter and the Excel preview.
import { describe, expect, it } from 'vitest'
import { toCSV } from '../../src/csv'
import { csvColumns } from '../../site/src/columns'
import { HEADERS, orders, orderTable } from '../../site/src/data'
import { naiveCSV } from '../../site/src/naive'
import {
  defaultLocale,
  excelPreview,
  excelReading,
  isFormula,
  LOCALES,
  summarize,
} from '../../site/src/preview'

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)
const naiveBytes = (): Uint8Array => utf8(naiveCSV(orderTable()))
const frontstashBytes = (locale: string): Uint8Array =>
  utf8(toCSV(orders, { columns: csvColumns, delimiter: 'auto', locale, timeZone: 'UTC' }))
const HYPERLINK = '=HYPERLINK("https://example.com","Click me")'

describe('site: the orders table', () => {
  it('has the cases the page talks about', () => {
    const table = orderTable()
    expect(table[0]).toEqual(HEADERS)
    const cells = table.flat()
    expect(cells).toContain('Иван Петров')
    expect(cells).toContain('Jürgen Müller')
    expect(cells).toContain('1234.5')
    expect(cells).toContain('-20')
    expect(cells).toContain('2025-03-14')
    expect(cells).toContain(HYPERLINK)
    expect(cells.some((c) => c.includes(',') && c.includes('"') && c.includes('\n'))).toBe(true)
  })
})

describe('site: naive CSV', () => {
  it('joins with commas and line feeds, no BOM and no quoting', () => {
    const csv = naiveCSV(orderTable())
    expect(csv.startsWith('ID,Customer,Total,Date,Note\n1001,Иван Петров,1234.5,2025-03-14,')).toBe(
      true,
    )
    expect(csv.charCodeAt(0)).not.toBe(0xfeff)
    expect(csv).toContain(`1002,Jürgen Müller,-20,2025-03-15,${HYPERLINK}\n`)
  })

  it('breaks the columns and rows on the note', () => {
    const { rows } = excelPreview(naiveBytes(), 'en-US')
    // The header and four records instead of three: the note's line break starts a new one.
    expect(rows).toHaveLength(5)
    expect(rows[1]!.map((c) => c.text).slice(2)).toEqual([
      '1234.5',
      '2025-03-14',
      'Call first',
      ' "urgent"',
    ])
    expect(rows[2]![0]!.text).toBe('back door')
  })
})

describe('site: what Excel will roughly show', () => {
  it('defaults the locale from the page language', () => {
    expect(LOCALES).toEqual(['en-US', 'de-DE', 'ru-RU'])
    expect(defaultLocale('en')).toBe('en-US')
    expect(defaultLocale('ru')).toBe('ru-RU')
  })

  it('reads a file without a BOM in the ANSI code page and splits on the list separator', () => {
    const bytes = naiveBytes()
    expect(excelReading(bytes, 'en-US')).toEqual({ encoding: 'windows-1252', delimiter: ',' })
    expect(excelReading(bytes, 'de-DE')).toEqual({ encoding: 'windows-1252', delimiter: ';' })
    expect(excelReading(bytes, 'ru-RU')).toEqual({ encoding: 'windows-1251', delimiter: ';' })
  })

  it('reads a file with a BOM as UTF-8', () => {
    for (const locale of LOCALES) {
      expect(excelReading(frontstashBytes(locale), locale).encoding).toBe('utf-8')
    }
  })

  it('garbles the naive file in every locale and splits it wrongly where `;` is the separator', () => {
    for (const locale of LOCALES) {
      const summary = summarize(excelPreview(naiveBytes(), locale), orderTable())
      expect({ locale, textOk: summary.textOk, shapeOk: summary.shapeOk }).toEqual({
        locale,
        textOk: false,
        shapeOk: false,
      })
    }
    expect(excelPreview(naiveBytes(), 'ru-RU').rows[0]).toEqual([
      { text: 'ID,Customer,Total,Date,Note', formula: false },
    ])
  })

  it('shows the frontstash file as the table in every locale', () => {
    for (const locale of LOCALES) {
      const preview = excelPreview(frontstashBytes(locale), locale)
      const summary = summarize(preview, orderTable())
      expect({ locale, ...summary }).toEqual({
        locale,
        rows: 4,
        columns: 5,
        shapeOk: true,
        textOk: true,
        formulas: 0,
      })
      expect(preview.rows[2]![4]).toEqual({ text: `'${HYPERLINK}`, formula: false })
      expect(preview.rows[2]![2]).toEqual({ text: '-20', formula: false })
    }
    expect(excelPreview(frontstashBytes('de-DE'), 'de-DE').rows[1]![2]!.text).toBe('1234,5')
  })

  it('marks the HYPERLINK cell as a formula in the naive grid only', () => {
    const naive = excelPreview(naiveBytes(), 'en-US').rows.flat()
    expect(naive.filter((c) => c.formula).map((c) => c.text)).toEqual([
      '=HYPERLINK("https://example.com"',
    ])
    expect(summarize(excelPreview(naiveBytes(), 'en-US'), orderTable()).formulas).toBe(1)
    for (const locale of LOCALES) {
      expect(
        excelPreview(frontstashBytes(locale), locale)
          .rows.flat()
          .some((c) => c.formula),
      ).toBe(false)
    }
  })

  it('tells formulas from numbers', () => {
    const formulas = ['=1+1', '@SUM(A1)', '+7 999', '-A1', '=HYPERLINK("x")']
    expect(formulas.filter((text) => !isFormula(text))).toEqual([])
    const plain = ['-20', '+5', '1234,5', '-0.5', 'text', "'=1+1", '']
    expect(plain.filter(isFormula)).toEqual([])
  })
})
