import * as fc from 'fast-check'
import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'

type Row = { a: string; b: string; c: string }

const text = fc.string({ unit: 'binary', maxLength: 30 })
const row = fc.record({ a: text, b: text, c: text })
const rows = fc.array(row, { minLength: 1, maxLength: 20 })
const delimiters = fc.constantFrom(',' as const, ';' as const, '\t' as const)
const eols = fc.constantFrom('\r\n' as const, '\n' as const)

function parse(csv: string, delimiter: string, newline: string): string[][] {
  const result = Papa.parse<string[]>(csv, { delimiter, newline: newline as '\r\n' | '\n' })
  expect(result.errors).toEqual([])
  return result.data
}

const guarded = (s: string): string => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s)

const asMatrix = (list: Row[], map: (s: string) => string = (s) => s): string[][] => [
  ['a', 'b', 'c'],
  ...list.map((r) => [map(r.a), map(r.b), map(r.c)]),
]

describe('toCSV properties (papaparse as the oracle)', () => {
  it('round-trips arbitrary strings without the injection guard', () => {
    fc.assert(
      fc.property(rows, delimiters, eols, fc.boolean(), (list, d, e, quoteAll) => {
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
    const risky = fc.oneof(
      text,
      fc.constantFrom('=', '+', '-', '@', '\t', '\r').chain((c) => text.map((t) => c + t)),
    )
    const riskyRows = fc.array(fc.record({ a: risky, b: risky, c: risky }), {
      minLength: 1,
      maxLength: 20,
    })
    fc.assert(
      fc.property(riskyRows, delimiters, (list, d) => {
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
        expect(parse(csv.slice(1), ',', '\r\n')).toEqual(asMatrix(list, guarded))
      }),
      { numRuns: 100 },
    )
  })
})

describe('typed date columns', () => {
  const dates = fc.date({
    min: new Date(Date.UTC(1900, 0, 1)),
    max: new Date(Date.UTC(2100, 11, 31, 23, 59, 59, 999)),
    noInvalidDate: true,
  })

  it("parses an 'iso' datetime cell back, in the same zone, to the date truncated to seconds", () => {
    const zones = fc.constantFrom(['UTC', 'Z'], ['Etc/GMT-9', '+09:00'], ['Etc/GMT+5', '-05:00'])
    fc.assert(
      fc.property(dates, zones, (d, [timeZone, offset]) => {
        const csv = toCSV([{ d }], {
          timeZone,
          bom: false,
          header: false,
          columns: [{ key: 'd', header: 'd', type: 'datetime' }],
        })
        expect(csv).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
        const back = new Date(`${csv.replace(' ', 'T')}${offset}`)
        expect(+back).toBe(Math.floor(+d / 1000) * 1000)
      }),
    )
  })
})
