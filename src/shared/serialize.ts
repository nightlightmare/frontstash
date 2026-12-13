// JSON with types (ADR 10). Plain JSON values are written exactly as `JSON.stringify` writes them.
// Other values become strings or arrays tagged with a leading NUL (`\0`):
//   BigInt `"\0B<digits>"`, Date `"\0D<ms>"`, undefined `"\0u"`,
//   Map `["\0M", [[k, v], …]]`, Set `["\0S", [v, …]]`.
// A user string that starts with `\0` is escaped as `"\0s<string>"`, so tags never collide with data.

const T = '\0'

/** Tag arrays this call created: their leading tag string must not be escaped. */
let tags: WeakSet<object>

const tag = (t: string, payload: unknown[]): unknown[] => {
  const a = [T + t, payload]
  tags.add(a)
  return a
}

function replace(this: Record<string, unknown>, k: string, v: unknown): unknown {
  const x = this[k]
  return typeof x == 'bigint'
    ? T + 'B' + x
    : x === undefined
      ? T + 'u'
      : x instanceof Date
        ? T + 'D' + x.getTime()
        : x instanceof Map
          ? tag('M', [...x])
          : x instanceof Set
            ? tag('S', [...x])
            : typeof v == 'string' && v[0] == T && !tags.has(this)
              ? T + 's' + v
              : v
}

/** `JSON.stringify` that also keeps `Date`, `Map`, `Set`, `BigInt` and `undefined`. */
export function serialize(v: unknown): string {
  tags = new WeakSet()
  return JSON.stringify(v, replace)
}

const revive = (x: unknown): unknown => {
  if (typeof x == 'string' && x[0] == T) {
    const rest = x.slice(2)
    const t = x[1]
    return t == 'B' ? BigInt(rest) : t == 'D' ? new Date(+rest) : t == 'u' ? undefined : rest
  }
  if (Array.isArray(x)) {
    const t = x[0]
    if (t == T + 'M') return new Map(revive(x[1]) as [unknown, unknown][])
    if (t == T + 'S') return new Set(revive(x[1]) as unknown[])
  }
  if (x && typeof x == 'object') {
    // Plain assignment: JSON.parse made every key (even `__proto__`) an own data property.
    for (const k of Object.keys(x)) (x as Record<string, unknown>)[k] = revive((x as never)[k])
  }
  return x
}

/** Inverse of {@link serialize}. Throws a `SyntaxError` on invalid JSON. */
export const deserialize = (s: string): unknown => revive(JSON.parse(s))
