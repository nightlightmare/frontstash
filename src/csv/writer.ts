import { cellText, quoteCell } from './escape'
import { decimalSeparatorFor, defaultLocale, resolveDelimiter } from './locale'
import type { Column, CsvOptions } from './types'

/** Incremental CSV writer shared by `toCSV` and `toCSVStream`, so both emit identical text. */
export interface Writer<R> {
  /** Text for one row, including what has to come before it (BOM, header, line break). */
  row(row: R): string
  /** Text still owed once the input ends (BOM and header when there were no rows). */
  end(): string
}

export function createWriter<R extends object>(opts: CsvOptions<R> = {}): Writer<R> {
  const locale = opts.locale ?? defaultLocale()
  const delimiter = resolveDelimiter(opts.delimiter ?? 'auto', locale)
  const decimal =
    !opts.decimalSeparator || opts.decimalSeparator === 'auto'
      ? decimalSeparatorFor(locale)
      : opts.decimalSeparator
  const eol = opts.eol ?? '\r\n'
  const guard = opts.injectionGuard !== false
  const all = opts.quote === 'all'
  const bom = opts.bom === false ? '' : '﻿'
  const withHeader = opts.header !== false
  let columns = opts.columns
  let started = false

  const cell = (value: unknown, format?: (v: unknown) => string): string => {
    const [text, numeric] = format ? [format(value), false] : cellText(value, decimal)
    return quoteCell(text, numeric, delimiter, guard, all)
  }
  const header = (cols: Column<R>[]): string => cols.map((c) => cell(c.header)).join(delimiter)

  return {
    row(row) {
      const cols = (columns ??= Object.keys(row).map((key): Column<R> => ({
        key: key as keyof R,
        header: key,
      })))
      const prefix = started ? eol : bom + (withHeader ? header(cols) + eol : '')
      started = true
      return (
        prefix +
        cols
          .map((c) =>
            cell(c.value ? c.value(row) : c.key === undefined ? undefined : row[c.key], c.format),
          )
          .join(delimiter)
      )
    },
    end() {
      return started ? '' : bom + (withHeader ? header(columns ?? []) : '')
    },
  }
}
