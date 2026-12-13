import { describe, expect, it } from 'vitest'
import { isEnvelope, isExpired, ttlToMs } from '../../src/storage/envelope'

describe('ttlToMs', () => {
  it('passes milliseconds through', () => {
    expect(ttlToMs(1500)).toBe(1500)
  })

  it.each([
    ['30s', 30_000],
    ['15m', 900_000],
    ['2h', 7_200_000],
    ['7d', 604_800_000],
    ['1.5h', 5_400_000],
    ['0.5s', 500],
  ] as const)('parses %s', (ttl, ms) => {
    expect(ttlToMs(ttl)).toBe(ms)
  })

  it.each([
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '',
    '15',
    'm',
    '15x',
    '-1m',
    '0m',
    ' 1m',
    '1 m',
  ])('rejects %j', (ttl) => {
    expect(() => ttlToMs(ttl as never)).toThrow(TypeError)
  })
})

describe('isEnvelope', () => {
  it.each([
    { v: 1, d: 1 },
    { v: 1, d: null },
    { v: 1, e: 5, d: 'x' },
    { v: 2, e: 5, a: 3, d: [] },
  ])('accepts %j', (x) => {
    expect(isEnvelope(x)).toBe(true)
  })

  it.each([null, 1, 'x', [], {}, { v: 1 }, { d: 1 }, { v: '1', d: 1 }, { v: 1, e: '5', d: 1 }])(
    'rejects %j',
    (x) => {
      expect(isEnvelope(x)).toBe(false)
    },
  )
})

describe('isExpired', () => {
  it('compares the expiry with now; no expiry never expires', () => {
    expect(isExpired({ v: 1, d: 1 }, 10)).toBe(false)
    expect(isExpired({ v: 1, e: 11, d: 1 }, 10)).toBe(false)
    expect(isExpired({ v: 1, e: 10, d: 1 }, 10)).toBe(true)
  })
})
