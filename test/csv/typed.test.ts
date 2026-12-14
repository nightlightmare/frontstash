import { describe, expect, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'
import { toCSVStream } from '../../src/csv/stream'
import type { Column, CsvOptions } from '../../src/csv/types'

type Row = { v: unknown }

/** The single data cell of a one-column CSV without BOM and header. */
const cell = (v: unknown, col: Partial<Column<Row>>, opts: CsvOptions<Row> = {}): string =>
  toCSV([{ v }], {
    locale: 'en-US',
    timeZone: 'UTC',
    ...opts,
    bom: false,
    header: false,
    columns: [{ key: 'v', header: 'v', ...col }],
  })

// 2024-01-02 23:30:05 UTC is 2024-01-03 08:30:05 in Tokyo.
const lateNight = new Date(Date.UTC(2024, 0, 2, 23, 30, 5, 678))

/** A typed date cell of `lateNight` with `dateFormat: 'locale'`. */
const write = (l: string, type: 'date' | 'datetime', timeZone = 'UTC') =>
  cell(lateNight, { type }, { locale: l, timeZone, dateFormat: 'locale', delimiter: ',' })

describe("type: 'number'", () => {
  const num = { type: 'number' } as const

  it('writes numeric strings as unguarded numbers', () => {
    expect(cell('-5', num)).toBe('-5')
    expect(cell('-5', {})).toBe("'-5")
    expect(cell('+7', num)).toBe('7')
  })

  it("uses the locale's decimal separator", () => {
    expect(cell('12.5', num, { locale: 'ru-RU' })).toBe('12,5')
    expect(cell('12.5', num)).toBe('12.5')
    expect(cell('12.5', num, { decimalSeparator: ',' })).toBe('"12,5"')
  })

  it('keeps numbers and bigints as before', () => {
    expect(cell(-1.5, num, { locale: 'de-DE' })).toBe('-1,5')
    expect(cell(10n, num)).toBe('10')
  })

  it('writes anything else as text', () => {
    expect(cell('', num)).toBe('')
    expect(cell('  ', num)).toBe('"  "')
    expect(cell('abc', num)).toBe('abc')
    expect(cell('Infinity', num)).toBe('Infinity')
    expect(cell('-Infinity', num)).toBe("'-Infinity")
    expect(cell('1,5', num)).toBe('"1,5"')
    expect(cell(null, num)).toBe('')
    expect(cell(true, num)).toBe('true')
  })
})

describe("type: 'date' / 'datetime'", () => {
  it("writes 'iso' by default", () => {
    expect(cell(lateNight, { type: 'date' })).toBe('2024-01-02')
    expect(cell(lateNight, { type: 'datetime' })).toBe('2024-01-02 23:30:05')
  })

  it('accepts epoch milliseconds and parsable strings', () => {
    expect(cell(+lateNight, { type: 'datetime' })).toBe('2024-01-02 23:30:05')
    expect(cell('2024-01-02T23:30:05Z', { type: 'datetime' })).toBe('2024-01-02 23:30:05')
  })

  it('uses wall time in timeZone, across midnight', () => {
    const tokyo = { timeZone: 'Asia/Tokyo' }
    expect(cell(lateNight, { type: 'date' }, tokyo)).toBe('2024-01-03')
    expect(cell(lateNight, { type: 'datetime' }, tokyo)).toBe('2024-01-03 08:30:05')
    expect(cell(lateNight, { type: 'date' }, { timeZone: 'America/New_York' })).toBe('2024-01-02')
  })

  it('writes midnight as 00, not 24', () => {
    expect(cell(Date.UTC(2024, 5, 1), { type: 'datetime' })).toBe('2024-06-01 00:00:00')
  })

  it("writes the locale's numeric short date with 'locale'", () => {
    expect(write('ru-RU', 'date')).toBe('02.01.2024')
    expect(write('ru-RU', 'datetime')).toBe('02.01.2024 23:30:05')
    expect(write('en-US', 'date')).toBe('1/2/2024')
    expect(write('en-US', 'datetime')).toBe('1/2/2024 23:30:05')
    expect(write('de-DE', 'date')).toBe('2.1.2024')
    expect(write('de-DE', 'datetime', 'Asia/Tokyo')).toBe('3.1.2024 08:30:05')
  })

  it('does not pad years before 1000 (spreadsheets have no dates before 1900)', () => {
    const d = new Date(Date.UTC(2024, 0, 2))
    d.setUTCFullYear(999)
    expect(cell(d, { type: 'date' })).toBe('999-01-02')
  })

  it('writes invalid dates as empty cells', () => {
    for (const v of [new Date(Number.NaN), 'not a date', '', null, undefined, {}, Number.NaN])
      expect(cell(v, { type: 'date' })).toBe('')
  })

  it('defaults to the runtime time zone', () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const columns: Column<Row>[] = [{ key: 'v', header: 'v', type: 'datetime' }]
    expect(toCSV([{ v: lateNight }], { columns, header: false, bom: false })).toBe(
      cell(lateNight, { type: 'datetime' }, { timeZone: zone }),
    )
  })

  it('throws a RangeError for an unknown time zone', () => {
    expect(() => cell(lateNight, { type: 'date' }, { timeZone: 'Mars/Olympus' })).toThrow(
      RangeError,
    )
  })
})

describe('typed columns and the rest of the writer', () => {
  it('lets format win over type', () => {
    expect(cell('-5', { type: 'number', format: (v) => typeof v })).toBe('string')
    expect(cell('-5', { type: 'number', format: String })).toBe("'-5")
    expect(cell(lateNight, { type: 'date', format: () => 'x' })).toBe('x')
  })

  it('keeps untyped Date cells as toISOString()', () => {
    expect(cell(lateNight, {})).toBe('2024-01-02T23:30:05.678Z')
  })

  it('works with value() columns and quotes typed cells when needed', () => {
    expect(
      cell(lateNight, { value: (r) => r.v, type: 'datetime' }, { quote: 'all', delimiter: ',' }),
    ).toBe('"2024-01-02 23:30:05"')
  })

  it('streams the same text as toCSV', async () => {
    const rows = [
      { n: '12.5', d: lateNight },
      { n: 'x', d: 'bad' },
    ]
    const opts: CsvOptions<(typeof rows)[number]> = {
      locale: 'ru-RU',
      timeZone: 'Asia/Tokyo',
      dateFormat: 'locale',
      columns: [
        { key: 'n', header: 'N', type: 'number' },
        { key: 'd', header: 'D', type: 'datetime' },
      ],
    }
    let streamed = ''
    for await (const chunk of toCSVStream(rows, opts)) streamed += chunk
    expect(streamed).toBe(toCSV(rows, opts))
    expect(streamed).toBe('\uFEFFN;D\r\n12,5;03.01.2024 08:30:05\r\nx;')
  })
})
