import { describe, expect, expectTypeOf, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'
import type { Column, CsvOptions } from '../../src/csv/types'

const BOM = '﻿'
const en = { locale: 'en-US' } as const
const plain = { ...en, bom: false } as const

describe('toCSV', () => {
  it('uses the keys of the first row as columns by default', () => {
    expect(
      toCSV(
        [
          { id: 1, name: 'Ann' },
          { id: 2, name: 'Bob' },
        ],
        plain,
      ),
    ).toBe('id,name\r\n1,Ann\r\n2,Bob')
  })

  it('adds a BOM by default and can omit it', () => {
    expect(toCSV([{ a: 1 }], en)).toBe(`${BOM}a\r\n1`)
    expect(toCSV([{ a: 1 }], { ...en, bom: false }).startsWith(BOM)).toBe(false)
  })

  it("supports eol '\\n'", () => {
    expect(toCSV([{ a: 1 }, { a: 2 }], { ...plain, eol: '\n' })).toBe('a\n1\n2')
  })

  it('can omit the header line', () => {
    expect(toCSV([{ a: 1 }, { a: 2 }], { ...plain, header: false })).toBe('1\r\n2')
  })

  it('accepts any iterable, including generators', () => {
    function* rows() {
      yield { a: 'x' }
      yield { a: 'y' }
    }
    expect(toCSV(rows(), plain)).toBe('a\r\nx\r\ny')
  })

  it('returns only the BOM for no rows and no columns', () => {
    expect(toCSV([], en)).toBe(BOM)
    expect(toCSV([], plain)).toBe('')
  })

  it('returns the header for no rows with explicit columns', () => {
    expect(toCSV<{ a: number }>([], { ...plain, columns: [{ key: 'a', header: 'A' }] })).toBe('A')
  })

  it('writes missing keys of later rows as empty cells', () => {
    const rows: Record<string, unknown>[] = [{ a: 1, b: 2 }, { a: 3 }]
    expect(toCSV(rows, plain)).toBe('a,b\r\n1,2\r\n3,')
  })

  describe('columns', () => {
    type Order = { id: number; customer: string; total: number; at: Date }
    const orders: Order[] = [
      { id: 1, customer: 'Ann', total: 10.5, at: new Date(Date.UTC(2026, 0, 1)) },
      { id: 2, customer: 'Bob, Jr.', total: 3, at: new Date(Date.UTC(2026, 1, 2)) },
    ]

    it('follows the column order and headers', () => {
      expect(
        toCSV(orders, {
          ...plain,
          columns: [
            { key: 'customer', header: 'Customer' },
            { key: 'id', header: 'ID' },
          ],
        }),
      ).toBe('Customer,ID\r\nAnn,1\r\n"Bob, Jr.",2')
    })

    it('uses value() for computed cells and format() to render them', () => {
      expect(
        toCSV(orders, {
          ...plain,
          columns: [
            { header: 'Label', value: (o) => `#${o.id}` },
            { key: 'at', header: 'Date', format: (v) => (v as Date).toISOString().slice(0, 10) },
            { key: 'total', header: 'Total', value: (o) => o.total * 2 },
          ],
        }),
      ).toBe('Label,Date,Total\r\n#1,2026-01-01,21\r\n#2,2026-02-02,6')
    })

    it('writes an empty cell for a column with neither key nor value', () => {
      expect(toCSV(orders.slice(0, 1), { ...plain, columns: [{ header: 'X' }] })).toBe('X\r\n')
    })

    it('escapes headers like any other cell', () => {
      expect(toCSV([{ a: 1 }], { ...plain, columns: [{ key: 'a', header: '=x, y' }] })).toBe(
        `"'=x, y"\r\n1`,
      )
    })

    it('types keys and value() against the row type', () => {
      expectTypeOf<Column<Order>['key']>().toEqualTypeOf<keyof Order | undefined>()
      expectTypeOf<NonNullable<Column<Order>['value']>>().parameter(0).toEqualTypeOf<Order>()
      expectTypeOf(toCSV<Order>)
        .parameter(1)
        .toEqualTypeOf<CsvOptions<Order> | undefined>()
      // @ts-expect-error unknown key
      toCSV(orders, { columns: [{ key: 'nope', header: 'N' }] })
    })
  })

  describe('delimiter and decimal separator', () => {
    const rows = [{ name: 'a;b', price: 1.5, qty: -2 }]

    it.each([
      ['ru-RU', 'name;price;qty\r\n"a;b";1,5;-2'],
      ['de-DE', 'name;price;qty\r\n"a;b";1,5;-2'],
      ['en-US', 'name,price,qty\r\na;b,1.5,-2'],
      ['en-GB', 'name,price,qty\r\na;b,1.5,-2'],
    ])("'auto' (the default) follows %s", (locale, csv) => {
      expect(toCSV(rows, { locale, bom: false })).toBe(csv)
    })

    it('lets the delimiter and decimal separator be set explicitly', () => {
      expect(
        toCSV(rows, { locale: 'ru-RU', bom: false, delimiter: ',', decimalSeparator: '.' }),
      ).toBe('name,price,qty\r\na;b,1.5,-2')
      expect(toCSV(rows, { locale: 'ru-RU', bom: false, delimiter: ',' })).toBe(
        'name,price,qty\r\na;b,"1,5",-2',
      )
      expect(toCSV(rows, { ...plain, delimiter: '\t', decimalSeparator: ',' })).toBe(
        'name\tprice\tqty\r\na;b\t1,5\t-2',
      )
    })
  })

  describe('injection guard', () => {
    const rows = [{ f: '=HYPERLINK("http://x")', n: -1, s: '-1' }]

    it('guards text but not numbers by default', () => {
      expect(toCSV(rows, plain)).toBe(`f,n,s\r\n"'=HYPERLINK(""http://x"")",-1,'-1`)
    })

    it('guards the output of format()', () => {
      expect(
        toCSV(rows, { ...plain, columns: [{ key: 'n', header: 'n', format: (v) => String(v) }] }),
      ).toBe(`n\r\n'-1`)
    })

    it('can be disabled', () => {
      expect(toCSV(rows, { ...plain, injectionGuard: false })).toBe(
        'f,n,s\r\n"=HYPERLINK(""http://x"")",-1,-1',
      )
    })
  })

  it("quotes every cell with quote: 'all'", () => {
    expect(toCSV([{ a: 1, b: null }], { ...plain, quote: 'all' })).toBe('"a","b"\r\n"1",""')
  })
})
