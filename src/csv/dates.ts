/** Wall-time parts (`year`, `month`, `day`, `hour`, `minute`, `second`), zero-padded to two digits. */
export type WallTime = Record<string, string>

/**
 * Reads a `Date`, epoch milliseconds or a string `Date` can parse as wall time in `timeZone`
 * (default: the runtime's); `undefined` for anything that is not a valid date. Shared by typed
 * CSV columns and `toXLSX`. An unknown `timeZone` throws a `RangeError`.
 */
export function wallTime(timeZone?: string): (value: unknown) => WallTime | undefined {
  const n = 'numeric'
  // en-GB: Latin digits, Gregorian calendar and a 00–23 clock by default.
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: n,
    month: n,
    day: n,
    hour: n,
    minute: n,
    second: n,
  })
  return (value) => {
    const d = new Date(
      value instanceof Date || typeof value == 'number' || typeof value == 'string' ? value : NaN,
    )
    if (isNaN(+d)) return
    // Part names → parts zero-padded to two digits: `month` → `01`.
    const p: WallTime = {}
    for (const { type, value: v } of fmt.formatToParts(d)) p[type] = v.padStart(2, '0')
    return p
  }
}

/** Formats one date cell; `''` for anything that is not a valid date. */
export type DateCell = (value: unknown, withTime: boolean) => string

/**
 * Date cells as wall time in `timeZone` (default: the runtime's): `iso` writes
 * `YYYY-MM-DD[ HH:mm:ss]`, otherwise the numeric short date of `locale` (plus ` HH:mm:ss`).
 * Accepts a `Date`, epoch milliseconds or a string `Date` can parse.
 */
export function dateCell(iso: boolean, locale: string, timeZone?: string): DateCell {
  const n = 'numeric'
  const wall = wallTime(timeZone)
  const short = new Intl.DateTimeFormat(iso ? 'en' : locale, {
    timeZone,
    year: n,
    month: n,
    day: n,
  })
  return (value, withTime) => {
    const p = wall(value)
    return p
      ? (iso ? `${p.year}-${p.month}-${p.day}` : short.format(new Date(value as string))) +
          (withTime ? ` ${p.hour}:${p.minute}:${p.second}` : '')
      : ''
  }
}
