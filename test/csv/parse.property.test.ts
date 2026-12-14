import * as fc from 'fast-check'
import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'
import { parseCSV } from '../../src/csv/parse'

const text = fc.string({ unit: 'binary', maxLength: 30 })
const rows = fc.array(fc.record({ a: text, b: text, c: text }), { minLength: 1, maxLength: 20 })
const eols = fc.constantFrom('\r\n' as const, '\n' as const)
const all = fc.constantFrom(',' as const, ';' as const, '\t' as const, '|' as const)

// A minimal RFC 4180 writer, so every delimiter (toCSV has no `|`) and per-cell quoting is covered.
const quote = (s: string): string => `"${s.replaceAll('"', '""')}"`
const write = (matrix: string[][], d: string, eol: string, quoteAll: boolean): string =>
  matrix
    .map((row) =>
      row
        .map((s) =>
          quoteAll || row.length === 1 || /^﻿|["\r\n]/.test(s) || s.includes(d) ? quote(s) : s,
        )
        .join(d),
    )
    .join(eol)

// Generous timeout: fast-check runs hundreds of cases; shared CI runners can be slow.
describe('parseCSV properties', { timeout: 30_000 }, () => {
  it('round-trips toCSV output for any strings, delimiter, eol and bom', () => {
    fc.assert(
      fc.property(
        rows,
        fc.constantFrom(',' as const, ';' as const, '\t' as const),
        eols,
        fc.boolean(),
        fc.boolean(),
        (list, delimiter, eol, bom, quoteAll) => {
          const csv = toCSV(list, {
            delimiter,
            eol,
            bom,
            injectionGuard: false,
            quote: quoteAll ? 'all' : 'auto',
          })
          expect(parseCSV(csv, { delimiter }).rows).toEqual(list)
          expect(parseCSV(new TextEncoder().encode(csv), { delimiter })).toMatchObject({
            rows: list,
            encoding: 'utf-8',
          })
        },
      ),
      { numRuns: 300 },
    )
  })

  it('round-trips the | delimiter and per-cell quoting', () => {
    fc.assert(
      fc.property(rows, all, eols, fc.boolean(), (list, d, eol, quoteAll) => {
        const matrix = [['a', 'b', 'c'], ...list.map((r) => [r.a, r.b, r.c])]
        expect(parseCSV(write(matrix, d, eol, quoteAll), { delimiter: d }).rows).toEqual(list)
      }),
      { numRuns: 300 },
    )
  })

  it('detects and decodes Cyrillic windows-1251 exactly', () => {
    const decoder = new TextDecoder('windows-1251')
    const table = new Map<string, number>()
    for (let b = 0; b < 256; b++) table.set(decoder.decode(Uint8Array.of(b)), b)
    const encode = (s: string): Uint8Array => Uint8Array.from(s, (c) => table.get(c)!)

    const letters = [...'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя']
    const cell = fc.string({
      unit: fc.constantFrom(...letters, ...' 0123456789,.;-"№«»—'),
      maxLength: 20,
    })
    const records = fc.array(fc.record({ Имя: cell, Сумма: cell }), {
      minLength: 1,
      maxLength: 15,
    })
    fc.assert(
      fc.property(records, eols, (list, eol) => {
        // The Cyrillic header alone makes the bytes invalid UTF-8.
        const bytes = encode(toCSV(list, { delimiter: ';', eol, bom: false }))
        expect(parseCSV(bytes)).toEqual({
          rows: list.map((r) => ({ Имя: guard(r.Имя), Сумма: guard(r.Сумма) })),
          headers: ['Имя', 'Сумма'],
          delimiter: ';',
          encoding: 'windows-1251',
        })
      }),
      { numRuns: 300 },
    )
  })

  it('agrees with papaparse on well-formed CSV', () => {
    const matrix = fc.array(fc.array(text, { minLength: 1, maxLength: 5 }), {
      minLength: 1,
      maxLength: 15,
    })
    fc.assert(
      fc.property(matrix, all, eols, fc.boolean(), (m, d, eol, quoteAll) => {
        const csv = write(m, d, eol, quoteAll)
        const papa = Papa.parse<string[]>(csv, { delimiter: d, newline: eol })
        expect(papa.errors).toEqual([])
        expect(parseCSV(csv, { header: false, delimiter: d }).rows).toEqual(papa.data)
      }),
      { numRuns: 500 },
    )
  })
})

const guard = (s: string): string => (/^[=+\-@]/.test(s) ? `'${s}` : s)
