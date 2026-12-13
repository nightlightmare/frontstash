import { describe, expect, it, vi } from 'vitest'
import { escapeCsvCell } from '../../src/csv/escape'

const opts = { delimiter: ',' } as const

describe('escapeCsvCell: quoting (RFC 4180)', () => {
  it('leaves plain text untouched', () => {
    expect(escapeCsvCell('hello', opts)).toBe('hello')
    expect(escapeCsvCell('Привет мир', opts)).toBe('Привет мир')
  })

  it('quotes cells containing the delimiter', () => {
    expect(escapeCsvCell('a,b', opts)).toBe('"a,b"')
    expect(escapeCsvCell('a;b', { delimiter: ';' })).toBe('"a;b"')
    expect(escapeCsvCell('a\tb', { delimiter: '\t', injectionGuard: false })).toBe('"a\tb"')
  })

  it('does not quote a semicolon when the delimiter is a comma', () => {
    expect(escapeCsvCell('a;b', opts)).toBe('a;b')
  })

  it('doubles quotes and wraps the cell', () => {
    expect(escapeCsvCell('say "hi"', opts)).toBe('"say ""hi"""')
    expect(escapeCsvCell('"', opts)).toBe('""""')
  })

  it('quotes line breaks', () => {
    expect(escapeCsvCell('a\nb', opts)).toBe('"a\nb"')
    expect(escapeCsvCell('a\r\nb', opts)).toBe('"a\r\nb"')
  })

  it('quotes leading and trailing spaces so no parser trims them', () => {
    expect(escapeCsvCell(' a', opts)).toBe('" a"')
    expect(escapeCsvCell('a ', opts)).toBe('"a "')
    expect(escapeCsvCell('a b', opts)).toBe('a b')
  })

  it('writes empty strings, null and undefined as empty cells', () => {
    expect(escapeCsvCell('', opts)).toBe('')
    expect(escapeCsvCell(null, opts)).toBe('')
    expect(escapeCsvCell(undefined, opts)).toBe('')
  })

  it("quotes every cell with quote: 'all', including empty ones", () => {
    expect(escapeCsvCell('a', { ...opts, quote: 'all' })).toBe('"a"')
    expect(escapeCsvCell('', { ...opts, quote: 'all' })).toBe('""')
    expect(escapeCsvCell(null, { ...opts, quote: 'all' })).toBe('""')
    expect(escapeCsvCell(1.5, { ...opts, quote: 'all' })).toBe('"1.5"')
  })

  it("resolves delimiter 'auto' and defaults to it", () => {
    expect(escapeCsvCell('x', { delimiter: 'auto' })).toBe('x')
    expect(escapeCsvCell('x')).toBe('x')
    vi.stubGlobal('navigator', { language: 'ru-RU' })
    try {
      expect(escapeCsvCell('a;b')).toBe('"a;b"')
      expect(escapeCsvCell('a,b')).toBe('a,b')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('escapeCsvCell: value types', () => {
  it('stringifies numbers, bigints and booleans', () => {
    expect(escapeCsvCell(42, opts)).toBe('42')
    expect(escapeCsvCell(-1.5, opts)).toBe('-1.5')
    expect(escapeCsvCell(10n, opts)).toBe('10')
    expect(escapeCsvCell(true, opts)).toBe('true')
    expect(escapeCsvCell(false, opts)).toBe('false')
    expect(escapeCsvCell(Number.NaN, opts)).toBe('NaN')
  })

  it('writes dates as ISO 8601', () => {
    expect(escapeCsvCell(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)), opts)).toBe(
      '2026-01-02T03:04:05.000Z',
    )
  })

  it('writes an invalid date as an empty cell', () => {
    expect(escapeCsvCell(new Date(Number.NaN), opts)).toBe('')
  })

  it('writes other objects as JSON', () => {
    expect(escapeCsvCell({ a: 1 }, opts)).toBe('"{""a"":1}"')
    expect(escapeCsvCell([1, 2], opts)).toBe('"[1,2]"')
  })

  it('writes symbols and functions via String()', () => {
    expect(escapeCsvCell(Symbol('s'), opts)).toBe('Symbol(s)')
  })
})

describe('escapeCsvCell: injection guard (OWASP)', () => {
  it.each(['=', '+', '-', '@', '\t', '\r'])('prefixes a string starting with %j', (ch) => {
    const out = escapeCsvCell(`${ch}SUM(A1)`, opts)
    expect(out.replace(/^"/, '').startsWith(`'${ch}`)).toBe(true)
  })

  it('quotes a guarded cell when it still needs quoting', () => {
    expect(escapeCsvCell('=1,2', opts)).toBe(`"'=1,2"`)
    expect(escapeCsvCell('\rx', opts)).toBe(`"'\rx"`)
  })

  it('does not touch numbers, so negatives stay numbers', () => {
    expect(escapeCsvCell(-5, opts)).toBe('-5')
    expect(escapeCsvCell(-5n, opts)).toBe('-5')
  })

  it('leaves dangerous characters in the middle alone', () => {
    expect(escapeCsvCell('a=b', opts)).toBe('a=b')
  })

  it('can be turned off', () => {
    expect(escapeCsvCell('=SUM(A1)', { ...opts, injectionGuard: false })).toBe('=SUM(A1)')
    expect(escapeCsvCell('-', { ...opts, injectionGuard: false })).toBe('-')
  })
})
