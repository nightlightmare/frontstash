import { defaultLocale, resolveDelimiter, type Delimiter } from './locale'
import type { CsvOptions } from './types'

const DANGEROUS = /^[=+\-@\t\r]/
const NEEDS_QUOTES = /["\r\n]|^\s|\s$/

/**
 * Turns any value into cell text. `number`/`bigint` are reported as numeric so the
 * injection guard skips them; `decimal` replaces the `.` of non-integer numbers.
 */
export function cellText(value: unknown, decimal = '.'): [text: string, numeric: boolean] {
  if (value == null) return ['', false]
  if (typeof value === 'number') return [String(value).replace('.', decimal), true]
  if (typeof value === 'bigint') return [String(value), true]
  if (value instanceof Date) return [Number.isNaN(+value) ? '' : value.toISOString(), false]
  if (typeof value === 'object') return [JSON.stringify(value), false]
  return [String(value), false]
}

/** Applies the injection guard and RFC 4180 quoting to cell text. */
export function quoteCell(
  text: string,
  numeric: boolean,
  delimiter: Delimiter,
  guard: boolean,
  all: boolean,
): string {
  if (guard && !numeric && DANGEROUS.test(text)) text = `'${text}`
  return all || NEEDS_QUOTES.test(text) || text.includes(delimiter)
    ? `"${text.replaceAll('"', '""')}"`
    : text
}

/**
 * Escapes one value as a CSV cell: RFC 4180 quoting plus the OWASP injection guard.
 * Numbers are written with a `.` decimal separator.
 */
export function escapeCsvCell(
  value: unknown,
  opts: Pick<CsvOptions<unknown>, 'delimiter' | 'injectionGuard' | 'quote'> = {},
): string {
  const [text, numeric] = cellText(value)
  return quoteCell(
    text,
    numeric,
    resolveDelimiter(opts.delimiter ?? 'auto', defaultLocale()),
    opts.injectionGuard !== false,
    opts.quote === 'all',
  )
}
