import type { Ttl } from './types'

/**
 * What a store writes for every key: `v` format version, `e` expiry (ms), `a` last use (LRU),
 * `c` codec flags (async store only, ADR 18), `d` data.
 */
export interface Envelope {
  v: number
  e?: number
  a?: number
  c?: number
  d: unknown
}

const UNITS: Record<string, number> = { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }

/** Converts a TTL to milliseconds. Throws a `TypeError` unless it is a positive finite duration. */
export function ttlToMs(ttl: Ttl): number {
  const match = typeof ttl === 'string' ? /^(\d*\.?\d+)([smhd])$/.exec(ttl) : null
  const ms = match ? +match[1]! * UNITS[match[2]!]! : ttl
  if (typeof ms !== 'number' || !(ms > 0) || ms === Infinity) {
    throw new TypeError(`[frontstash] invalid ttl: ${ttl}`)
  }
  return ms
}

const isNum = (x: unknown): x is number => typeof x === 'number'
const isOptNum = (x: unknown): boolean => x === undefined || isNum(x)

export function isEnvelope(x: unknown): x is Envelope {
  // `Object(x)` has no `d` for primitives, `null` and `undefined`.
  if (!('d' in Object(x))) return false
  const { v, e, a } = x as Envelope
  return isNum(v) && isOptNum(e) && isOptNum(a)
}

// `undefined <= now` is false: entries without an expiry never expire.
export const isExpired = (env: Envelope, now: number): boolean => env.e! <= now
