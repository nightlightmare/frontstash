/** One output column. Without `value`, the cell is `row[key]`; `format` post-processes it. */
export interface Column<R> {
  key?: keyof R
  header: string
  /** Computed cell value; takes precedence over `key`. */
  value?: (row: R) => unknown
  /** Turns the raw value into cell text, e.g. to format dates or numbers. */
  format?: (v: unknown) => string
}

export interface CsvOptions<R> {
  /** Defaults to the keys of the first row. */
  columns?: Column<R>[]
  /** Default `'auto'`: `;` for decimal-comma locales (ru, de, fr…), `,` otherwise. */
  delimiter?: ',' | ';' | '\t' | 'auto'
  /** Default `'\r\n'` (RFC 4180). */
  eol?: '\r\n' | '\n'
  /** Default `true`: a UTF-8 BOM, which Excel needs to detect UTF-8. */
  bom?: boolean
  /** Default `true`: write a header line. */
  header?: boolean
  /** Default `'auto'`: quote only cells that need it. */
  quote?: 'auto' | 'all'
  /** Default `true`: prefix `'` to text cells starting with `=`, `+`, `-`, `@`, tab or CR. */
  injectionGuard?: boolean
  /** Used by `'auto'` settings; defaults to `navigator.language` or `'en'`. */
  locale?: string
  /** Decimal separator for numbers; default `'auto'` follows `locale`. */
  decimalSeparator?: 'auto' | '.' | ','
}
