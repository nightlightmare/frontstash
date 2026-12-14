export type ParseDelimiter = ',' | ';' | '\t' | '|'

export interface ParseOptions {
  /** Default `true`: the first record is the header and rows are objects. */
  header?: boolean
  /** Default `'auto'`: the most consistent of `;` `,` tab `|` in the first 10 records. */
  delimiter?: ParseDelimiter | 'auto'
  /**
   * Byte input only. Default `'auto'`: BOM, else strict UTF-8, else windows-1251 or windows-1252.
   * Any other value is a `TextDecoder` label; an unknown one throws a `RangeError`.
   */
  encoding?: 'auto' | (string & {})
}

export interface ParseResult<Row> {
  rows: Row[]
  /** The header record; `undefined` with `header: false`. */
  headers: string[] | undefined
  /** The delimiter used (detected or given). */
  delimiter: ParseDelimiter
  /** The encoding used (`TextDecoder#encoding`); `null` for string input. */
  encoding: string | null
}

// A quoted field: a quote at the start of input or after a candidate delimiter or line break.
const QUOTED = /(?<![^,;\t|\r\n])"[^"]*(?:""[^"]*)*"?/g

const decode = (bytes: Uint8Array, label: string): [string, string] => {
  const [a, b, c] = bytes
  if (label === 'auto') {
    label =
      a === 0xef && b === 0xbb && c === 0xbf
        ? 'utf-8'
        : a === 0xff && b === 0xfe
          ? 'utf-16le'
          : a === 0xfe && b === 0xff
            ? 'utf-16be'
            : ''
    if (!label) {
      try {
        return [new TextDecoder('utf-8', { fatal: true }).decode(bytes), 'utf-8']
      } catch {
        let high = 0
        let letters = 0
        for (const x of bytes) {
          if (x > 191) (high++, letters++)
          else if ((x | 32) > 96 && (x | 32) < 123) letters++
        }
        label = high && high * 10 >= letters * 3 ? 'windows-1251' : 'windows-1252'
      }
    }
  }
  const decoder = new TextDecoder(label)
  return [decoder.decode(bytes), decoder.encoding]
}

const detect = (text: string): ParseDelimiter => {
  const lines = text
    .slice(0, 65_536)
    .replace(QUOTED, '')
    .split(/[\r\n]+/)
    .filter(Boolean)
    .slice(0, 10)
  let best: ParseDelimiter = ','
  let bestRecords = 0
  let bestCount = 0
  for (const d of ';,\t|' as unknown as ParseDelimiter[]) {
    const counts = lines.map((line) => line.split(d).length - 1)
    for (const count of counts) {
      const records = counts.filter((x) => x === count).length
      if (count && (records > bestRecords || (records === bestRecords && count > bestCount))) {
        best = d
        bestRecords = records
        bestCount = count
      }
    }
  }
  return best
}

const records = (s: string, d: string): string[][] => {
  const out: string[][] = []
  const stop = new RegExp(`[${d}\r\n]`, 'g')
  const n = s.length
  let i = 0
  while (i < n) {
    const row: string[] = []
    let quoted: boolean
    let end: string | undefined
    do {
      let cell = ''
      quoted = s[i] === '"'
      if (quoted) {
        let j = i
        while ((j = s.indexOf('"', j + 1)) >= 0 && s[j + 1] === '"') j++
        if (j < 0) j = n
        cell = s.slice(i + 1, j).replaceAll('""', '"')
        i = j + 1
      }
      stop.lastIndex = i
      const m = stop.test(s) ? stop.lastIndex - 1 : n
      row.push(cell + s.slice(i, m))
      end = s[m]
      i = m + 1
    } while (end === d)
    if (end === '\r' && s[i] === '\n') i++
    if (row.length > 1 || row[0] || quoted) out.push(row)
  }
  return out
}

/**
 * Parses CSV from a string or bytes (e.g. `await file.arrayBuffer()`), detecting the delimiter
 * and, for bytes, the encoding (UTF-8/16 with BOM, UTF-8, windows-1251, windows-1252). Lenient
 * like Excel: never throws on content. Cells stay strings.
 */
export function parseCSV(
  input: string | ArrayBuffer | ArrayBufferView,
  opts?: ParseOptions & { header?: true },
): ParseResult<Record<string, string>>
export function parseCSV(
  input: string | ArrayBuffer | ArrayBufferView,
  opts: ParseOptions & { header: false },
): ParseResult<string[]>
export function parseCSV(
  input: string | ArrayBuffer | ArrayBufferView,
  opts: ParseOptions = {},
): ParseResult<Record<string, string> | string[]> {
  let text = input
  let encoding: string | null = null
  if (typeof input !== 'string') {
    const bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : null
    if (!bytes) throw new TypeError('parseCSV: expected a string, ArrayBuffer or ArrayBufferView')
    ;[text, encoding] = decode(bytes, opts.encoding ?? 'auto')
  }
  text = (text as string).replace(/^﻿/, '')
  const delimiter = !opts.delimiter || opts.delimiter === 'auto' ? detect(text) : opts.delimiter
  const rows = records(text, delimiter)
  if (opts.header === false) return { rows, headers: undefined, delimiter, encoding }
  const headers = rows.shift() ?? []
  return {
    rows: rows.map((row) => Object.fromEntries(headers.map((h, k) => [h, row[k] ?? '']))),
    headers,
    delimiter,
    encoding,
  }
}
