// The Import page's samples (docs/design/promo.md Q15): the Windows-1251 map and the generated
// files parse back to their rows.
import { describe, expect, it } from 'vitest'
import { parseCSV } from '../../src/csv'
import { cp1251Byte, encodeCp1251 } from '../../site/src/cp1251'
import { MAX_BYTES, megabytes, PREVIEW_ROWS } from '../../site/src/limits'
import { EXCEL_ROWS, excelSample, ONE_C_ROWS, oneCSample } from '../../site/src/samples'

const LETTERS = [...Array.from({ length: 64 }, (_, i) => String.fromCharCode(0x410 + i)), 'Ё', 'ё']

describe('site: cp1251', () => {
  it('round-trips every Cyrillic letter, № and ASCII through TextDecoder', () => {
    expect(LETTERS).toHaveLength(66)
    const ascii = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i)).join('')
    const text = LETTERS.join('') + '№' + ascii
    expect(new TextDecoder('windows-1251').decode(encodeCp1251(text))).toBe(text)
    for (const letter of LETTERS) {
      expect(new TextDecoder('windows-1251').decode(encodeCp1251(letter))).toBe(letter)
    }
  })

  it('has no byte for other characters', () => {
    for (const char of ['ü', '«', '€', '😀', 'ab']) expect(cp1251Byte(char)).toBeUndefined()
    expect(() => encodeCp1251('Müller')).toThrow(RangeError)
  })
})

describe('site: the sample files', () => {
  const asObjects = (rows: string[][]) =>
    rows.slice(1).map((row) => Object.fromEntries(rows[0]!.map((h, i) => [h, row[i]])))

  it('1C: Windows-1251 with ; parses to the rows', () => {
    const { name, bytes } = oneCSample()
    expect(name).toMatch(/\.csv$/)
    expect([...bytes.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf])
    const result = parseCSV(bytes)
    expect(result.encoding).toBe('windows-1251')
    expect(result.delimiter).toBe(';')
    expect(result.headers).toEqual(ONE_C_ROWS[0])
    expect(result.rows).toEqual(asObjects(ONE_C_ROWS))
    expect(result.rows[0]!['Номенклатура']).toBe('Ёлочная гирлянда "Звезда"')
  })

  it('Excel: UTF-8 with a BOM and , parses to the rows', () => {
    const { name, bytes } = excelSample()
    expect(name).toMatch(/\.csv$/)
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const result = parseCSV(bytes)
    expect(result.encoding).toBe('utf-8')
    expect(result.delimiter).toBe(',')
    expect(result.headers).toEqual(EXCEL_ROWS[0])
    expect(result.rows).toEqual(asObjects(EXCEL_ROWS))
  })
})

describe('site: the import limits', () => {
  it('refuses files over 20 MB and shows 100 rows', () => {
    expect(MAX_BYTES).toBe(20 * 1024 * 1024)
    expect(PREVIEW_ROWS).toBe(100)
    expect(megabytes(MAX_BYTES + 1)).toBe('20.0')
    expect(megabytes(25 * 1024 * 1024)).toBe('25.0')
  })
})
