// JSON with types (ADR 10). Plain JSON values are written exactly as `JSON.stringify` writes them.
// Other values become strings tagged with a leading NUL (`\0`) and a type letter:
//   BigInt `"\0B<digits>"`, Date `"\0D<ms>"`, undefined `"\0u"`,
//   Map `"\0M<serialized [[k, v], …]>"`, Set `"\0S<serialized [v, …]>"`.
// A user string that starts with `\0` is escaped as `"\0s<string>"`, so tags never collide with data.

const T = '\0'

function replace(this: Record<string, unknown>, k: string, v: unknown): unknown {
  const x = this[k]
  return typeof x == 'bigint'
    ? T + 'B' + x
    : x === undefined
      ? T + 'u'
      : x instanceof Date
        ? T + 'D' + +x
        : x instanceof Map
          ? T + 'M' + serialize([...x])
          : x instanceof Set
            ? T + 'S' + serialize([...x])
            : typeof x == 'string' && x[0] == T
              ? T + 's' + x
              : v
}

/** `JSON.stringify` that also keeps `Date`, `Map`, `Set`, `BigInt` and `undefined`. */
export const serialize = (v: unknown): string => JSON.stringify(v, replace)

/** Decoders by type letter. */
const TAGS: Record<string, (r: string) => unknown> = {
  B: BigInt,
  D: (r) => new Date(+r),
  M: (r) => new Map(deserialize(r) as []),
  S: (r) => new Set(deserialize(r) as []),
  u: () => {},
  s: (r) => r,
}

const revive = (x: any): unknown => {
  if (typeof x == 'string' && x[0] == T) return TAGS[x[1]!]!(x.slice(2))
  // Plain assignment: JSON.parse made every key (even `__proto__`) an own data property.
  if (x && typeof x == 'object') for (const k of Object.keys(x)) x[k] = revive(x[k])
  return x
}

/** Inverse of {@link serialize}. Throws a `SyntaxError` on invalid JSON. */
export const deserialize = (s: string): unknown => revive(JSON.parse(s))
