import type { CsvOptions } from './types'
import { createWriter } from './writer'

/**
 * Builds a CSV string: RFC 4180 quoting, UTF-8 BOM, `\r\n` line breaks, a locale-aware
 * delimiter and the CSV-injection guard by default. Works in browsers and in Node.
 */
export function toCSV<R extends object>(rows: Iterable<R>, opts?: CsvOptions<R>): string {
  const writer = createWriter(opts)
  let out = ''
  for (const row of rows) out += writer.row(row)
  return out + writer.end()
}
