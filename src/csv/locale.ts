/** The resolved, concrete CSV delimiter. */
export type Delimiter = ',' | ';' | '\t'

/** `navigator.language` when available (browsers, Node 21+), otherwise `'en'`. Read lazily. */
export function defaultLocale(): string {
  return (typeof navigator !== 'undefined' && navigator?.language) || 'en'
}

/** The decimal separator `Intl` uses for `locale`; `'.'` when the locale tag is invalid. */
export function decimalSeparatorFor(locale: string): string {
  try {
    return (
      new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ??
      '.'
    )
  } catch {
    return '.'
  }
}

/** `'auto'` picks `;` for decimal-comma locales (like Excel does) and `,` otherwise. */
export function resolveDelimiter(delimiter: Delimiter | 'auto', locale: string): Delimiter {
  return delimiter !== 'auto' ? delimiter : decimalSeparatorFor(locale) === ',' ? ';' : ','
}
