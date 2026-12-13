import type { Ttl } from './types'

/** What a store writes for every key: `v` format version, `e` expiry (ms), `a` last use (LRU), `d` data. */
export interface Envelope {
  v: number
  e?: number
  a?: number
  d: unknown
}

const UNITS: Record<string, number> = { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }

/** Converts a TTL to milliseconds. Throws a `TypeError` unless it is a positive finite duration. */
export function ttlToMs(ttl: Ttl): number {
  const match = typeof ttl === 'string' ? /^(\d*\.?\d+)([smhd])$/.exec(ttl) : null
  const ms = match ? Number(match[1]) * UNITS[match[2]!]! : ttl
  if (typeof ms !== 'number' || !(ms > 0) || ms === Infinity) {
    throw new TypeError(`[frontstash] invalid ttl: ${String(ttl)}`)
  }
  return ms
}

const isNum = (x: unknown): x is number => typeof x === 'number'

export function isEnvelope(x: unknown): x is Envelope {
  if (typeof x !== 'object' || x === null || !('d' in x)) return false
  const { v, e, a } = x as Envelope
  return isNum(v) && (e === undefined || isNum(e)) && (a === undefined || isNum(a))
}

export const isExpired = (env: Envelope, now: number): boolean =>
  env.e !== undefined && env.e <= now
