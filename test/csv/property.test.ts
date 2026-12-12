import fc from 'fast-check'
import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'

type Row = { a: string; b: string; c: string }

const text = fc.string({ unit: 'binary', maxLength: 30 })
const row = fc.record({ a: text, b: text, c: text })
const rows = fc.array(row, { minLength: 1, maxLength: 20 })
const delimiter = fc.constantFrom(',' as const, ';' as const, '\t' as const)
const eol = fc.constantFrom('\r\n' as const, '\n' as const)

function parse(csv: string, delimiter: string, newline: string): string[][] {
  const result = Papa.parse<string[]>(csv, { delimiter, newline: newline as '\r\n' | '\n' })
  expect(result.errors).toEqual([])
  return result.data
}

const asMatrix = (list: Row[], map: (s: string) => string = (s) => s): string[][] => [
  ['a', 'b', 'c'],
  ...list.map((r) => [map(r.a), map(r.b), map(r.c)]),
]

describe('toCSV properties (papaparse as the oracle)', () => {
  it('round-trips arbitrary strings without the injection guard', () => {
    fc.assert(
      fc.property(rows, delimiter, eol, fc.boolean(), (list, d, e, quoteAll) => {
        const csv = toCSV(list, {
          delimiter: d,
          eol: e,
          bom: false,
          injectionGuard: false,
          quote: quoteAll ? 'all' : 'auto',
        })
        expect(parse(csv, d, e)).toEqual(asMatrix(list))
      }),
      { numRuns: 300 },
    )
  })

  it("round-trips with the guard, which only prefixes dangerous cells with '", () => {
    const guarded = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s)
    const risky = fc.oneof(
      text,
      fc.constantFrom('=', '+', '-', '@', '\t', '\r').chain((c) => text.map((t) => c + t)),
    )
    const riskyRows = fc.array(fc.record({ a: risky, b: risky, c: risky }), {
      minLength: 1,
      maxLength: 20,
    })
    fc.assert(
      fc.property(riskyRows, delimiter, (list, d) => {
        const csv = toCSV(list, { delimiter: d, bom: false })
        expect(parse(csv, d, '\r\n')).toEqual(asMatrix(list, guarded))
      }),
      { numRuns: 300 },
    )
  })

  it('starts with exactly one BOM by default', () => {
    fc.assert(
      fc.property(rows, (list) => {
        const csv = toCSV(list, { locale: 'en-US' })
        expect(csv.startsWith('﻿')).toBe(true)
        expect(parse(csv.slice(1), ',', '\r\n')).toEqual(
          asMatrix(list, (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s)),
        )
      }),
      { numRuns: 100 },
    )
  })
})
