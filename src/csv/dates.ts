/** Formats one date cell; `''` for anything that is not a valid date. */
export type DateCell = (value: unknown, withTime: boolean) => string

/**
 * Date cells as wall time in `timeZone` (default: the runtime's): `iso` writes
 * `YYYY-MM-DD[ HH:mm:ss]`, otherwise the numeric short date of `locale` (plus ` HH:mm:ss`).
 * Accepts a `Date`, epoch milliseconds or a string `Date` can parse.
 */
export function dateCell(iso: boolean, locale: string, timeZone?: string): DateCell {
  const n = 'numeric'
  const date: Intl.DateTimeFormatOptions = { timeZone, year: n, month: n, day: n }
  // en-GB: Latin digits, Gregorian calendar and a 00–23 clock by default.
  const parts = new Intl.DateTimeFormat('en-GB', { ...date, hour: n, minute: n, second: n })
  const short = new Intl.DateTimeFormat(iso ? 'en' : locale, date)
  return (value, withTime) => {
    const d = new Date(
      value instanceof Date || typeof value == 'number' || typeof value == 'string' ? value : NaN,
    )
    if (isNaN(+d)) return ''
    // Part names → parts zero-padded to two digits: `month` → `01`.
    const p: Record<string, string> = {}
    for (const { type, value } of parts.formatToParts(d)) p[type] = value.padStart(2, '0')
    return (
      (iso ? `${p.year}-${p.month}-${p.day}` : short.format(d)) +
      (withTime ? ` ${p.hour}:${p.minute}:${p.second}` : '')
    )
  }
}
