import { readFileSync } from 'node:fs'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { parseCSV, type ParseResult } from '../../src/csv/parse'

const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`fixtures/${name}`, import.meta.url)))

const bytes = (...list: number[]): Uint8Array => Uint8Array.from(list)
const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)
const raw = (s: string, delimiter: ',' | ';' | '\t' | '|' = ','): string[][] =>
  parseCSV(s, { header: false, delimiter }).rows

describe('parseCSV: result shape', () => {
  it('maps records to objects by the header line by default', () => {
    expect(parseCSV('a,b\r\n1,2\r\n3,4')).toEqual({
      rows: [
        { a: '1', b: '2' },
        { a: '3', b: '4' },
      ],
      headers: ['a', 'b'],
      delimiter: ',',
      encoding: null,
    })
  })

  it('returns string arrays and no headers with header: false', () => {
    expect(parseCSV('a,b\n1,2', { header: false })).toEqual({
      rows: [
        ['a', 'b'],
        ['1', '2'],
      ],
      headers: undefined,
      delimiter: ',',
      encoding: null,
    })
  })

  it('returns empty results for empty input', () => {
    expect(parseCSV('')).toEqual({ rows: [], headers: [], delimiter: ',', encoding: null })
    expect(parseCSV('', { header: false }).rows).toEqual([])
    expect(parseCSV(new ArrayBuffer(0)).encoding).toBe('utf-8')
  })

  it('fills missing cells with empty strings and ignores extra cells', () => {
    expect(parseCSV('a,b,c\n1\n1,2,3,4').rows).toEqual([
      { a: '1', b: '', c: '' },
      { a: '1', b: '2', c: '3' },
    ])
  })

  it('lets the last column win for duplicate headers', () => {
    expect(parseCSV('a,b,a\n1,2,3').rows).toEqual([{ a: '3', b: '2' }])
  })

  it('keeps unusual header names as own properties', () => {
    const [row] = parseCSV('__proto__,constructor\n1,2').rows
    expect(Object.keys(row!)).toEqual(['__proto__', 'constructor'])
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype)
    expect(row!.__proto__).toBe('1')
  })

  it('has typed overloads', () => {
    expectTypeOf(parseCSV('')).toEqualTypeOf<ParseResult<Record<string, string>>>()
    expectTypeOf(parseCSV('', { header: true })).toEqualTypeOf<
      ParseResult<Record<string, string>>
    >()
    expectTypeOf(parseCSV('', { header: false })).toEqualTypeOf<ParseResult<string[]>>()
    expectTypeOf(parseCSV('').delimiter).toEqualTypeOf<',' | ';' | '\t' | '|'>()
  })
})

describe('parseCSV: input types', () => {
  it('accepts strings, ArrayBuffers and any ArrayBufferView', () => {
    const data = utf8('xa,b\n1,2')
    const expected = [{ a: '1', b: '2' }]
    expect(parseCSV(data.subarray(1)).rows).toEqual(expected)
    expect(parseCSV(data.buffer.slice(1) as ArrayBuffer).rows).toEqual(expected)
    expect(parseCSV(new DataView(data.buffer, 1)).rows).toEqual(expected)
    expect(parseCSV(Buffer.from('a,b\n1,2')).rows).toEqual(expected)
  })

  it('throws a TypeError for other input types', () => {
    for (const input of [null, undefined, 1, {}, ['a,b'], new Blob(['a'])]) {
      // @ts-expect-error: invalid input on purpose
      expect(() => parseCSV(input)).toThrow(TypeError)
    }
  })
})

describe('parseCSV: encoding', () => {
  it('reads plain UTF-8 without a BOM', () => {
    expect(parseCSV(utf8('имя;город\nЁжик;Москва'))).toMatchObject({
      rows: [{ имя: 'Ёжик', город: 'Москва' }],
      delimiter: ';',
      encoding: 'utf-8',
    })
  })

  it('strips a UTF-8 BOM from bytes and from strings', () => {
    expect(parseCSV(utf8('﻿a,b\n1,2'))).toMatchObject({
      headers: ['a', 'b'],
      encoding: 'utf-8',
    })
    expect(parseCSV('﻿a,b\n1,2').headers).toEqual(['a', 'b'])
    expect(raw('﻿﻿a')).toEqual([['﻿a']])
  })

  it('decodes UTF-16LE and UTF-16BE files by their BOM', () => {
    const expected = [
      { name: 'Zoë', city: 'Zürich' },
      { name: 'Ёжик', city: 'Москва' },
    ]
    expect(parseCSV(fixture('utf16le-bom.csv'))).toMatchObject({
      rows: expected,
      headers: ['name', 'city'],
      encoding: 'utf-16le',
    })
    expect(parseCSV(fixture('utf16be-bom.csv'))).toMatchObject({
      rows: expected,
      headers: ['name', 'city'],
      encoding: 'utf-16be',
    })
  })

  it('detects a 1C-style windows-1251 file with ; and decimal commas', () => {
    expect(parseCSV(fixture('1c-windows-1251.csv'))).toEqual({
      headers: ['Номенклатура', 'Артикул', 'Количество', 'Цена', 'Сумма'],
      rows: [
        {
          Номенклатура: 'Карандаш чёрнографитный',
          Артикул: 'КР-001',
          Количество: '120',
          Цена: '12,50',
          Сумма: '1 500,00',
        },
        {
          Номенклатура: 'Бумага "Снегурочка", А4',
          Артикул: 'БМ-204',
          Количество: '10',
          Цена: '350,00',
          Сумма: '3 500,00',
        },
        {
          Номенклатура: 'Скрепки №3',
          Артикул: 'СК-3',
          Количество: '5',
          Цена: '45,90',
          Сумма: '229,50',
        },
      ],
      delimiter: ';',
      encoding: 'windows-1251',
    })
  })

  it('detects a French windows-1252 file', () => {
    expect(parseCSV(fixture('french-windows-1252.csv'))).toMatchObject({
      headers: ['Référence', 'Désignation', 'Quantité', 'Prix unitaire (€)'],
      rows: [
        { Référence: 'A-12', Désignation: 'Crème brûlée', Quantité: '3' },
        { Référence: 'B-07', Désignation: 'Pâté en croûte', 'Prix unitaire (€)': '12,90' },
        { Référence: 'C-33', Désignation: 'Œufs à la neige', Quantité: '2' },
      ],
      delimiter: ';',
      encoding: 'windows-1252',
    })
  })

  it('switches to windows-1251 at 30% high letter bytes', () => {
    // 3 high bytes among 10 letters: 30% → windows-1251.
    const at30 = bytes(0xc0, 0xc1, 0xc2, ...utf8('abcdefg'))
    expect(parseCSV(at30, { header: false })).toMatchObject({
      rows: [['АБВabcdefg']],
      encoding: 'windows-1251',
    })
    // 3 of 11: below 30% → windows-1252.
    const below = bytes(0xc0, 0xc1, 0xc2, ...utf8('abcdefgh'))
    expect(parseCSV(below, { header: false })).toMatchObject({
      rows: [['ÀÁÂabcdefgh']],
      encoding: 'windows-1252',
    })
  })

  it('counts upper- and lower-case ASCII letters, and nothing else, as letters', () => {
    // 3 high of 10 letters; digits, punctuation and 0x80–0xBF bytes are not letters.
    const mixed = bytes(
      0xc0,
      0xe0,
      0xff,
      0x80,
      0xbf,
      ...utf8('AZaz@[`{0123456789'),
      0x41,
      0x7a,
      0x5a,
    )
    expect(parseCSV(mixed).encoding).toBe('windows-1251')
    expect(parseCSV(bytes(0xc0, 0xe0, 0xff, ...utf8('AZazAZa'))).encoding).toBe('windows-1251')
    expect(parseCSV(bytes(0xc0, 0xe0, 0xff, ...utf8('AZazAZaz'))).encoding).toBe('windows-1252')
  })

  it('falls back to windows-1252 when invalid UTF-8 has no letters at all', () => {
    expect(parseCSV(bytes(0x80, 0x31), { header: false })).toMatchObject({
      rows: [['€1']],
      encoding: 'windows-1252',
    })
  })

  it('uses an explicit label as given, even when a BOM says otherwise', () => {
    const cp1251 = fixture('1c-windows-1251.csv')
    expect(parseCSV(cp1251, { encoding: 'cp1251' }).encoding).toBe('windows-1251')
    expect(parseCSV(cp1251, { encoding: 'latin1' })).toMatchObject({
      encoding: 'windows-1252',
      delimiter: ';',
    })
    expect(parseCSV(utf8('é'), { encoding: 'windows-1252', header: false }).rows).toEqual([['Ã©']])
    expect(parseCSV(utf8('﻿a'), { encoding: 'UTF-8' })).toMatchObject({
      headers: ['a'],
      encoding: 'utf-8',
    })
    // An explicit decoder is not fatal: invalid bytes become U+FFFD.
    expect(parseCSV(bytes(0x61, 0xff), { encoding: 'utf-8' }).headers).toEqual(['a�'])
  })

  it("throws TextDecoder's RangeError for an unknown label", () => {
    expect(() => parseCSV(utf8('a'), { encoding: 'nope' })).toThrow(RangeError)
  })

  it('ignores encoding for string input', () => {
    expect(parseCSV('a', { encoding: 'nope' }).encoding).toBeNull()
  })
})

const detect = (s: string) => parseCSV(s).delimiter

describe('parseCSV: delimiter detection', () => {
  it.each([
    ['a,b,c\n1,2,3', ','],
    ['a;b;c\n1;2;3', ';'],
    ['a\tb\tc\n1\t2\t3', '\t'],
    ['a|b|c\n1|2|3', '|'],
  ] as const)('detects %j as %j', (s, d) => {
    expect(detect(s)).toBe(d)
  })

  it('defaults to a comma when no candidate occurs', () => {
    expect(detect('a\nb\nc')).toBe(',')
    expect(detect('')).toBe(',')
  })

  it('prefers consistency over frequency (decimal commas)', () => {
    expect(detect('name;price\nA;1,5\nB;2\nC;3,25')).toBe(';')
    expect(detect('name;a;b\nx;1,5,6;2\ny;1;2\nz;3;4')).toBe(';')
  })

  it('breaks ties by the higher count, then by the order ; , tab |', () => {
    expect(detect('a,b,c;d\n1,2,3;4')).toBe(',')
    expect(detect('a,b;c\n1,2;3')).toBe(';')
    expect(detect('a,b\tc\n1,2\t3')).toBe(',')
    expect(detect('a\tb|c\n1\t2|3')).toBe('\t')
  })

  it('ignores candidates inside quoted fields, including quoted line breaks', () => {
    expect(detect('"a,b,c";x\n"1,""2"",3";y\n"q\n,,,";z')).toBe(';')
    expect(parseCSV('"a,b,c";x\n"1,""2"",3";y').rows).toEqual([{ 'a,b,c': '1,"2",3', x: 'y' }])
  })

  it('counts candidates after a stray quote in an unquoted field', () => {
    expect(detect('a 1/2" pipe;b\nc;d')).toBe(';')
  })

  it('looks at the first 10 non-empty records only', () => {
    const head = 'a;b\n\n'.repeat(10)
    expect(detect(head + 'x,y,z\n'.repeat(20))).toBe(';')
    expect(detect('a;b\n' + 'x,y,z\n'.repeat(2))).toBe(',')
  })

  it('looks at the first 64 KiB only', () => {
    expect(detect(`a,b\n${'x'.repeat(70_000)}\n${'c;d\n'.repeat(5)}`)).toBe(',')
    expect(detect(`${'x'.repeat(65_534)};y\n1,2\n3,4`)).toBe(';')
  })

  it('uses an explicit delimiter as given', () => {
    expect(parseCSV('a;b,c\n1;2,3', { delimiter: ',' })).toMatchObject({
      delimiter: ',',
      headers: ['a;b', 'c'],
    })
  })
})

describe('parseCSV: lenient RFC 4180 parsing', () => {
  it('splits records at \\r\\n, \\n and a lone \\r', () => {
    expect(raw('a\r\nb\nc\rd')).toEqual([['a'], ['b'], ['c'], ['d']])
    expect(raw('a\n\rb')).toEqual([['a'], ['b']])
  })

  it('skips empty lines but keeps records with empty cells', () => {
    expect(raw('\n\na,b\r\n\r\n\n,\n\r1,2\n\n')).toEqual([
      ['a', 'b'],
      ['', ''],
      ['1', '2'],
    ])
    expect(raw('a\n""\nb')).toEqual([['a'], [''], ['b']])
  })

  it('keeps a trailing empty cell', () => {
    expect(raw('a,\n,')).toEqual([
      ['a', ''],
      ['', ''],
    ])
  })

  it('unescapes quoted fields with delimiters, quotes and line breaks', () => {
    expect(raw('"a,b","say ""hi""","x\r\ny\nz\rw"')).toEqual([['a,b', 'say "hi"', 'x\r\ny\nz\rw']])
    expect(raw('"",""""')).toEqual([['', '"']])
  })

  it('keeps a quote inside an unquoted field literal', () => {
    expect(raw('5" pipe,a"b"c,x""')).toEqual([['5" pipe', 'a"b"c', 'x""']])
    expect(raw(' "a",b')).toEqual([[' "a"', 'b']])
  })

  it('appends text after a closing quote to the cell', () => {
    expect(raw('"ab"cd,"x" y"z",e')).toEqual([['abcd', 'x y"z"', 'e']])
  })

  it('runs an unterminated quote to the end of input', () => {
    expect(raw('a,"b,c\nd,e')).toEqual([['a', 'b,c\nd,e']])
    expect(raw('a,"b""c')).toEqual([['a', 'b"c']])
    expect(raw('"')).toEqual([['']])
  })

  it('does not trim or convert cells and keeps the injection guard', () => {
    expect(raw(" a , 1.50 ,'=SUM(A1),true,")).toEqual([[' a ', ' 1.50 ', "'=SUM(A1)", 'true', '']])
  })

  it('never throws on content', () => {
    for (const s of ['"', '""', '"""', ',"', '\r', '\r\n"\r', 'a"""b', '﻿', '\uD800'])
      expect(() => parseCSV(s)).not.toThrow()
    expect(() => parseCSV(bytes(0xff, 0xfe, 0x00))).not.toThrow()
    expect(() => parseCSV(bytes(0xfe, 0xff, 0x00))).not.toThrow()
  })

  it('parses a large file', { timeout: 30_000 }, () => {
    const line = '"Ivanov, Ivan";ivan@example.com;123,45;"multi\nline"\r\n'
    const s = 'name;email;sum;note\r\n' + line.repeat(20_000)
    const { rows } = parseCSV(s)
    expect(rows).toHaveLength(20_000)
    expect(rows[19_999]).toEqual({
      name: 'Ivanov, Ivan',
      email: 'ivan@example.com',
      sum: '123,45',
      note: 'multi\nline',
    })
  })
})
