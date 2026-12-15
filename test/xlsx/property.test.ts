// Round trip through an independent reader (docs/spec.md §6.2): for any rows of strings,
// numbers, booleans and dates, `toXLSX` read back with SheetJS gives the same values.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { toXLSX } from '../../src/xlsx'

/** What XML 1.0 cannot carry; `toXLSX` drops these characters. */
const forbidden = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

const text = fc.oneof(
  fc.string({ unit: 'binary' }),
  // Control characters, markup, edge spaces, line breaks and literal `_xHHHH_` escapes.
  fc
    .array(
      fc.constantFrom(
        '_x0041_',
        '_x005F_',
        '_x00e9_',
        '_x',
        '_',
        '\0',
        '\x01',
        '\x1F',
        '\t',
        '\r',
        '\n',
        '\r\n',
        ' ',
        '&',
        '<',
        '>',
        '"',
        "'",
        '=SUM(A1)',
        'Ё',
        '📊',
        '\uD800',
        '\uFFFF',
        'a',
      ),
    )
    .map((parts) => parts.join('')),
)

const value = fc.oneof(
  text,
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer(),
  fc.boolean(),
  // Excel's date range: 1900-01-01 to 9999-12-31.
  fc.date({
    min: new Date(Date.UTC(1900, 0, 1)),
    max: new Date(Date.UTC(9999, 11, 31, 23, 59, 59)),
    noInvalidDate: true,
  }),
)

const KEYS = ['a', 'b', 'c', 'd']
const rows = fc.array(fc.tuple(...KEYS.map(() => value)), { maxLength: 8 })

/**
 * The 1900-system serial of a date truncated to whole seconds, computed independently of the
 * writer: days since 1899-12-30, one less before March 1900 (Excel counts 29 February 1900).
 */
const serial = (d: Date): number => {
  const v = Math.floor(+d / 1000) / 86400 + 25569
  return v < 61 ? v - 1 : v
}

describe('toXLSX read back with SheetJS', () => {
  it('gives the same values', { timeout: 30_000 }, async () => {
    await fc.assert(
      fc.asyncProperty(rows, fc.boolean(), async (data, compress) => {
        const objects = data.map((r) => Object.fromEntries(KEYS.map((k, i) => [k, r[i]])))
        const blob = await toXLSX(objects, {
          columns: KEYS.map((k) => ({ key: k, header: k })),
          timeZone: 'UTC',
          compress,
        })
        const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { cellNF: true })
        const sheet = wb.Sheets[wb.SheetNames[0]!]!
        const at = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })]

        /** A cell as SheetJS read it, reduced to what is compared. */
        const read = (r: number, c: number) => {
          const cell = at(r, c)
          if (cell?.t !== 'n' || !XLSX.SSF.is_date(cell.z ?? 'General'))
            return cell && { t: cell.t, v: cell.v }
          // A date: the exact number SheetJS read, and its calendar date through SheetJS. Its
          // conversion of the time of day is lossy for large serials (it rounds to 15 digits,
          // then truncates to the second), so the time is checked through the number only.
          const code = XLSX.SSF.parse_date_code(Math.floor(cell.v))
          return { t: 'd', v: cell.v, date: [code.y, code.m, code.d] }
        }
        /** The cell `toXLSX` should have written for `want`. */
        const expected = (want: unknown) => {
          if (typeof want === 'string') {
            const clean = want.replace(forbidden, '')
            // SheetJS turns CRLF into LF when reading XLSX; a lone CR survives (`&#13;`).
            return clean ? { t: 's', v: clean.replaceAll('\r\n', '\n') } : undefined
          }
          if (typeof want === 'number') return { t: 'n', v: want === 0 ? 0 : want }
          if (typeof want === 'boolean') return { t: 'b', v: want }
          const d = want as Date
          return {
            t: 'd',
            v: serial(d),
            date: [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()],
          }
        }

        expect(KEYS.map((_, c) => read(0, c))).toEqual(KEYS.map((k) => ({ t: 's', v: k })))
        expect(data.map((line, i) => line.map((_, c) => read(i + 1, c)))).toEqual(
          data.map((line) => line.map(expected)),
        )
      }),
      { numRuns: 150 },
    )
  })
})
