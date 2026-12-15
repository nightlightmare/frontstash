/// <reference types="node" />
import { describe, expect, it, vi } from 'vitest'
import type { Column } from '../../src/csv'
import { toXLSX, type XlsxOptions } from '../../src/xlsx'
import { unzip } from '../unzip'

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Row = Record<string, unknown>

/** All parts of the workbook as text, by name. */
const parts = async (rows: Iterable<Row> | AsyncIterable<Row>, opts?: XlsxOptions<Row>) =>
  Object.fromEntries(
    (await unzip(await toXLSX(rows, opts))).map((e) => [e.name, e.data.toString('utf8')]),
  )

/** The inside of `<sheetData>`. */
const sheet = async (rows: Iterable<Row> | AsyncIterable<Row>, opts?: XlsxOptions<Row>) => {
  const xml = (await parts(rows, opts))['xl/worksheets/sheet1.xml']!
  return /<sheetData>(.*)<\/sheetData>|<sheetData\/>/s.exec(xml)![1] ?? ''
}

/** The XML of the single data cell holding `v`, or `''` when no cell is written. */
const cell = async (v: unknown, col: Partial<Column<Row>> = {}, opts: XlsxOptions<Row> = {}) => {
  const data = await sheet([{ v }], {
    timeZone: 'UTC',
    ...opts,
    header: false,
    columns: [{ key: 'v', header: 'v', ...col }],
  })
  return /^(?:<row r="1">(.*)<\/row>)?$/s.exec(data)![1] ?? ''
}

const str = (t: string, preserve = false) =>
  `<c r="A1" t="inlineStr"><is><t${preserve ? ' xml:space="preserve"' : ''}>${t}</t></is></c>`
const num = (v: string | number, s?: number) => `<c r="A1"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`

/** Days since 1899-12-30 for a UTC wall time, as spreadsheets store dates. */
const serial = (y: number, m: number, d: number, h = 0, mi = 0, s = 0): number =>
  Date.UTC(y, m - 1, d, h, mi, s) / 864e5 + 25569

describe('toXLSX: package', () => {
  it('writes the six parts with their content types and relationships', async () => {
    const blob = await toXLSX([{ a: 1 }])
    expect(blob.type).toBe(MIME)
    const entries = await unzip(blob)
    expect(entries.map((e) => e.name)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ])
    const p = Object.fromEntries(entries.map((e) => [e.name, e.data.toString('utf8')]))
    for (const xml of Object.values(p))
      expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')).toBe(true)
    const types = p['[Content_Types].xml']!
    expect(types).toContain(
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    )
    expect(types).toContain('<Default Extension="xml" ContentType="application/xml"/>')
    for (const [part, type] of [
      ['/xl/workbook.xml', 'sheet.main'],
      ['/xl/styles.xml', 'styles'],
      ['/xl/worksheets/sheet1.xml', 'worksheet'],
    ])
      expect(types).toContain(
        `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`,
      )
    expect(p['_rels/.rels']).toContain(
      'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"',
    )
    const rels = p['xl/_rels/workbook.xml.rels']!
    expect(rels).toContain(
      'Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"',
    )
    expect(rels).toContain(
      'Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"',
    )
    expect(p['xl/workbook.xml']).toContain('<sheet name="Sheet1" sheetId="1" r:id="rId1"/>')
  })

  it('declares exactly three cell formats: general, built-in date 14 and date-time 22', async () => {
    const styles = (await parts([]))['xl/styles.xml']!
    expect(/<cellXfs count="3">(.*)<\/cellXfs>/.exec(styles)![1]).toBe(
      '<xf/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="22" applyNumberFormat="1"/>',
    )
    expect(styles).not.toContain('<numFmts')
  })

  it('deflates parts by default and stores them with compress: false', async () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ id: i, name: 'row' }))
    const deflated = await unzip(await toXLSX(rows))
    expect(deflated.find((e) => e.name.endsWith('sheet1.xml'))!.method).toBe(8)
    const stored = await unzip(await toXLSX(rows, { compress: false }))
    expect(stored.every((e) => e.method === 0)).toBe(true)
  })
})

describe('toXLSX: rows and columns', () => {
  it('uses the keys of the first row and writes a header row', async () => {
    expect(await sheet([{ a: 'x', b: 2 }, { b: 3 }])).toBe(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c><c r="B1" t="inlineStr"><is><t>b</t></is></c></row>' +
        '<row r="2"><c r="A2" t="inlineStr"><is><t>x</t></is></c><c r="B2"><v>2</v></c></row>' +
        '<row r="3"><c r="B3"><v>3</v></c></row>',
    )
  })

  it('takes columns with key, value() and header, and skips the header with header: false', async () => {
    const columns: Column<Row>[] = [
      { header: 'Sum', value: (r) => (r.a as number) + 1 },
      { key: 'a', header: 'A' },
      { header: 'none' },
    ]
    expect(await sheet([{ a: 1 }], { columns })).toBe(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Sum</t></is></c><c r="B1" t="inlineStr"><is><t>A</t></is></c><c r="C1" t="inlineStr"><is><t>none</t></is></c></row>' +
        '<row r="2"><c r="A2"><v>2</v></c><c r="B2"><v>1</v></c></row>',
    )
    expect(await sheet([{ a: 1 }], { columns, header: false })).toBe(
      '<row r="1"><c r="A1"><v>2</v></c><c r="B1"><v>1</v></c></row>',
    )
  })

  it('writes only the header for no rows, and an empty sheet without columns', async () => {
    expect(await sheet([], { columns: [{ key: 'a', header: 'A' }] })).toBe(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>A</t></is></c></row>',
    )
    expect(await sheet([])).toBe('')
  })

  it('skips rows without cells but keeps the row numbers', async () => {
    expect(await sheet([{ a: 1 }, { a: null }, { a: 3 }], { header: false })).toBe(
      '<row r="1"><c r="A1"><v>1</v></c></row><row r="3"><c r="A3"><v>3</v></c></row>',
    )
  })

  it('names columns A…Z, AA…, up to XFD', async () => {
    const row = Object.fromEntries(Array.from({ length: 16384 }, (_, i) => [`k${i}`, 1]))
    const data = await sheet([row], { header: false })
    const refs = [...data.matchAll(/<c r="([A-Z]+)1"/g)].map((m) => m[1])
    expect(refs).toHaveLength(16384)
    expect([refs[0], refs[25], refs[26], refs[51], refs[52], refs[701], refs[702]]).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ])
    expect(refs.at(-1)).toBe('XFD')
  })

  it('accepts async iterables', async () => {
    async function* rows() {
      yield { a: 1 }
      await Promise.resolve()
      yield { a: 2 }
    }
    expect(await sheet(rows(), { header: false })).toBe(
      '<row r="1"><c r="A1"><v>1</v></c></row><row r="2"><c r="A2"><v>2</v></c></row>',
    )
  })
})

describe('toXLSX: cells', () => {
  it('writes strings inline, never as formulas', async () => {
    expect(await cell('abc')).toBe(str('abc'))
    expect(await cell('=SUM(A1:A2)')).toBe(str('=SUM(A1:A2)'))
    expect(await cell('Ёлка 📊')).toBe(str('Ёлка 📊'))
  })

  it('writes finite numbers and safe bigints as numbers, other bigints as text', async () => {
    expect(await cell(1.5)).toBe(num(1.5))
    expect(await cell(-0)).toBe(num(0))
    expect(await cell(1e21)).toBe(num('1e+21'))
    expect(await cell(5e-324)).toBe(num('5e-324'))
    expect(await cell(-12n)).toBe(num(-12))
    expect(await cell(2n ** 53n - 1n)).toBe(num('9007199254740991'))
    expect(await cell(2n ** 53n)).toBe(str('9007199254740992'))
    expect(await cell(-(2n ** 60n))).toBe(str('-1152921504606846976'))
  })

  it('writes booleans as t="b"', async () => {
    expect(await cell(true)).toBe('<c r="A1" t="b"><v>1</v></c>')
    expect(await cell(false)).toBe('<c r="A1" t="b"><v>0</v></c>')
  })

  it('writes no cell for null, undefined, empty strings, NaN and ±Infinity', async () => {
    const values = [null, undefined, '', NaN, Infinity, -Infinity]
    expect(await Promise.all(values.map((v) => cell(v)))).toEqual(values.map(() => ''))
  })

  it('writes objects and arrays as JSON text, other values as their string', async () => {
    expect(await cell({ a: [1, 'x'] })).toBe(str('{&#34;a&#34;:[1,&#34;x&#34;]}'))
    expect(await cell([1, 2])).toBe(str('[1,2]'))
    expect(await cell(Symbol('s'))).toBe(str('Symbol(s)'))
  })

  it('writes format() output as a string cell', async () => {
    const format = (v: unknown) => `${v as number}`
    expect(await cell(5, { format })).toBe(str('5'))
    expect(await cell(new Date(0), { format: () => 'x', type: 'date' })).toBe(str('x'))
    expect(await cell(5, { format: () => '' })).toBe('')
  })

  it("coerces numeric strings in 'number' columns", async () => {
    const type = 'number'
    expect(await cell('12.5', { type })).toBe(num(12.5))
    expect(await cell(' -5 ', { type })).toBe(num(-5))
    expect(await cell(7, { type })).toBe(num(7))
    expect(await cell('007', { type })).toBe(num(7))
    expect(await cell('12,5', { type })).toBe(str('12,5'))
    expect(await cell('Infinity', { type })).toBe(str('Infinity'))
    expect(await cell(' ', { type })).toBe(str(' ', true))
    expect(await cell('007')).toBe(str('007'))
  })

  it('writes Date values as date-time serials (style 2)', async () => {
    expect(await cell(new Date(Date.UTC(2024, 0, 2, 23, 30, 5)))).toBe(
      num(serial(2024, 1, 2, 23, 30, 5), 2),
    )
    expect(await cell(new Date(NaN))).toBe('')
    expect(await cell('2024-01-02')).toBe(str('2024-01-02'))
  })

  it("writes 'date' columns as whole-day serials (style 1) in timeZone", async () => {
    const late = Date.UTC(2024, 0, 2, 23, 30, 5, 678)
    expect(await cell(late, { type: 'date' })).toBe(num(serial(2024, 1, 2), 1))
    expect(await cell(late, { type: 'date' }, { timeZone: 'Asia/Tokyo' })).toBe(
      num(serial(2024, 1, 3), 1),
    )
    expect(await cell('2024-12-31T10:00:00Z', { type: 'date' })).toBe(num(45657, 1))
  })

  it("writes 'datetime' columns as serials truncated to seconds (style 2)", async () => {
    const late = new Date(Date.UTC(2024, 0, 2, 23, 30, 5, 678))
    expect(await cell(late, { type: 'datetime' })).toBe(num(serial(2024, 1, 2, 23, 30, 5), 2))
    expect(await cell(late, { type: 'datetime' }, { timeZone: 'America/New_York' })).toBe(
      num(serial(2024, 1, 2, 18, 30, 5), 2),
    )
    expect(await cell(Date.UTC(1999, 11, 31, 0, 0, 59), { type: 'datetime' })).toBe(
      num(serial(1999, 12, 31, 0, 0, 59), 2),
    )
  })

  it('writes no cell for invalid dates in typed columns', async () => {
    const values = ['soon', null, true, {}, NaN]
    expect(await Promise.all(values.map((v) => cell(v, { type: 'datetime' })))).toEqual(
      values.map(() => ''),
    )
  })

  it("follows Excel's 1900 leap-year bug before March 1900", async () => {
    const date = { type: 'date' } as const
    expect(await cell('1900-01-01', date)).toBe(num(1, 1))
    expect(await cell('1900-02-28T12:00:00Z', { type: 'datetime' })).toBe(num(59.5, 2))
    expect(await cell('1900-03-01', date)).toBe(num(61, 1))
    expect(await cell('9999-12-31T23:59:59Z', { type: 'datetime' })).toBe(
      num(serial(9999, 12, 31, 23, 59, 59), 2),
    )
  })

  it('writes dates Excel cannot show (before 1900, after 9999) as ISO-like text', async () => {
    expect(await cell('1899-12-31T10:20:30Z', { type: 'datetime' })).toBe(
      str('1899-12-31 10:20:30'),
    )
    expect(await cell('1899-12-31T10:20:30Z', { type: 'date' })).toBe(str('1899-12-31'))
    expect(await cell(Date.UTC(10000, 0, 1), { type: 'date' })).toBe(str('10000-01-01'))
  })

  it('rejects an unknown timeZone with a RangeError', async () => {
    await expect(toXLSX([{ d: new Date() }], { timeZone: 'Mars/Base' })).rejects.toThrow(RangeError)
  })
})

describe('toXLSX: XML text', () => {
  it('escapes markup characters and carriage returns', async () => {
    expect(await cell(`a&b<c>"d'`)).toBe(str(`a&#38;b&#60;c&#62;&#34;d'`))
    expect(await cell('a\r\nb')).toBe(str('a&#13;\nb', true))
  })

  it('drops characters XML 1.0 forbids', async () => {
    expect(await cell('\0a\x01b\x1Fc\uFFFEd\uFFFFe\uD800f\uDFFFg')).toBe(str('abcdefg'))
    expect(await cell('\x00')).toBe('')
    expect(await cell('a\tb')).toBe(str('a\tb'))
    expect(await cell('📊')).toBe(str('📊'))
  })

  it('escapes literal _xHHHH_ sequences', async () => {
    expect(await cell('_x0041_')).toBe(str('_x005F_x0041_'))
    expect(await cell('a_x00fF_b')).toBe(str('a_x005F_x00fF_b'))
    expect(await cell('_x0041_x0042_')).toBe(str('_x005F_x0041_x005F_x0042_'))
    expect(await cell('_x004_ _x00G1_ x0041_')).toBe(str('_x004_ _x00G1_ x0041_'))
  })

  it('preserves edge spaces and line breaks', async () => {
    expect(await cell(' a')).toBe(str(' a', true))
    expect(await cell('a ')).toBe(str('a ', true))
    expect(await cell('a\nb')).toBe(str('a\nb', true))
    expect(await cell('a b')).toBe(str('a b'))
  })

  it('escapes headers like cells', async () => {
    expect(await sheet([], { columns: [{ header: ' <h> ' }] })).toBe(
      `<row r="1">${str(' &#60;h&#62; ', true)}</row>`,
    )
  })
})

describe('toXLSX: sheet name', () => {
  const name = async (sheetName: string) =>
    /<sheet name="([^"]*)"/.exec((await parts([], { sheetName }))['xl/workbook.xml']!)![1]

  it('replaces []:*?/\\ and edge apostrophes, cuts to 31 characters, escapes XML', async () => {
    expect(await name('a[b]c:d*e?f/g\\h')).toBe('a_b_c_d_e_f_g_h')
    expect(await name("'Q1's'")).toBe("_Q1's_")
    expect(await name('x'.repeat(40))).toBe('x'.repeat(31))
    expect(await name('Отчёт & "итоги" <2024>')).toBe('Отчёт &#38; &#34;итоги&#34; &#60;2024&#62;')
    expect(await name('a\x01b')).toBe('ab')
  })

  it("falls back to 'Sheet1' for an empty name", async () => {
    expect(await name('')).toBe('Sheet1')
    expect(await name('\x01')).toBe('Sheet1')
  })
})

/** `n` rows whose only value is empty, so they write no cells. */
function* emptyRows(n: number) {
  for (let i = 0; i < n; i++) yield { a: null }
}

describe('toXLSX: limits', () => {
  it('rejects more than 16 384 columns', async () => {
    const columns = Array.from({ length: 16385 }, (_, i) => ({ header: `c${i}` }))
    await expect(toXLSX([], { columns })).rejects.toThrow(RangeError)
  })

  it('rejects a cell over 32 767 characters, after dropping forbidden ones', async () => {
    await expect(toXLSX([{ a: 'x'.repeat(32767) }], { header: false })).resolves.toBeInstanceOf(
      Blob,
    )
    await expect(toXLSX([{ a: 'x'.repeat(32767) + '\0' }])).resolves.toBeInstanceOf(Blob)
    await expect(toXLSX([{ a: 'x'.repeat(32768) }])).rejects.toThrow(RangeError)
    await expect(toXLSX([], { columns: [{ header: 'x'.repeat(32768) }] })).rejects.toThrow(
      RangeError,
    )
  })

  // Two passes over a million (empty, so cheap) rows: slow under coverage instrumentation.
  it('rejects more than 1 048 576 rows, the header included', { timeout: 60_000 }, async () => {
    const columns = [{ key: 'a' as const, header: 'A' }]
    await expect(
      toXLSX(emptyRows(1048576), { columns, header: false, compress: false }),
    ).resolves.toBeInstanceOf(Blob)
    await expect(toXLSX(emptyRows(1048576), { columns, compress: false })).rejects.toThrow(
      RangeError,
    )
  })
})

describe('toXLSX: abort', () => {
  it('rejects with the reason of an aborted signal before reading rows', async () => {
    const reason = new Error('stop')
    const next = vi.fn<() => IteratorResult<Row>>(() => ({ done: true, value: undefined }))
    const rows = { [Symbol.iterator]: () => ({ next }) }
    await expect(toXLSX(rows, { signal: AbortSignal.abort(reason) })).rejects.toBe(reason)
    expect(next).not.toHaveBeenCalled()
  })

  it('checks the signal every 1 000 sheet rows', async () => {
    const ctrl = new AbortController()
    let pulled = 0
    function* rows() {
      for (;;) {
        if (++pulled === 10) ctrl.abort('enough')
        yield { a: pulled }
      }
    }
    await expect(toXLSX(rows(), { signal: ctrl.signal, header: false })).rejects.toBe('enough')
    expect(pulled).toBe(1000)
  })

  it('passes the signal to the ZIP writer', async () => {
    const ctrl = new AbortController()
    function* rows() {
      yield { a: 1 }
      ctrl.abort('late')
    }
    await expect(toXLSX(rows(), { signal: ctrl.signal })).rejects.toBe('late')
  })
})
