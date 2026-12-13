import { describe, expect, it } from 'vitest'
import { deserialize, serialize } from '../src/shared/serialize'

const roundTrip = (v: unknown): unknown => deserialize(serialize(v))

describe('serialize / deserialize', () => {
  it('writes plain JSON values exactly like JSON.stringify', () => {
    const value = { a: [1, 'x', true, null], b: { c: 'Привет "q"\n' } }
    expect(serialize(value)).toBe(JSON.stringify(value))
    expect(serialize({ v: 1, e: 5, d: 'dark' })).toBe('{"v":1,"e":5,"d":"dark"}')
    expect(deserialize('{"v":1,"d":[1,{"a":"b"}]}')).toEqual({ v: 1, d: [1, { a: 'b' }] })
  })

  it('round-trips Date, including an invalid one', () => {
    const d = new Date(Date.UTC(2026, 11, 13, 10, 30))
    const out = roundTrip({ d }) as { d: Date }
    expect(out.d).toBeInstanceOf(Date)
    expect(out.d.getTime()).toBe(d.getTime())
    expect(Number.isNaN((roundTrip(new Date(Number.NaN)) as Date).getTime())).toBe(true)
  })

  it('round-trips Map and Set with any keys and values', () => {
    const map = new Map<unknown, unknown>([
      ['a', 1],
      [2, new Set([1, 'b'])],
      [{ k: 1 }, [new Date(0)]],
    ])
    expect(roundTrip(map)).toStrictEqual(map)
    expect(roundTrip(new Set(['x', new Map([[1, 2]])]))).toStrictEqual(
      new Set(['x', new Map([[1, 2]])]),
    )
    expect(roundTrip({ m: new Map(), s: new Set() })).toStrictEqual({ m: new Map(), s: new Set() })
  })

  it('round-trips BigInt', () => {
    expect(roundTrip(12345678901234567890n)).toBe(12345678901234567890n)
    expect(roundTrip([-1n, 0n])).toStrictEqual([-1n, 0n])
  })

  it('keeps undefined in objects and arrays', () => {
    const out = roundTrip({ a: undefined, b: [undefined, 1] }) as Record<string, unknown>
    expect('a' in out).toBe(true)
    expect(out).toStrictEqual({ a: undefined, b: [undefined, 1] })
    expect(roundTrip(undefined)).toBeUndefined()
  })

  it('escapes strings that look like tags', () => {
    const tricky = ['\0', '\0u', '\0B1', '\0D0', '\0M', '\0S', '\0s', '\0sx']
    expect(roundTrip(tricky)).toStrictEqual(tricky)
    expect(roundTrip(['\0M[]', '\0S[1]'])).toStrictEqual(['\0M[]', '\0S[1]'])
    expect(roundTrip(new Map([['\0S', '\0M']]))).toStrictEqual(new Map([['\0S', '\0M']]))
    expect(roundTrip({ '\0u': '\0u' })).toStrictEqual({ '\0u': '\0u' })
  })

  it('keeps __proto__ keys as own data', () => {
    const out = roundTrip(JSON.parse('{"__proto__":{"x":1}}')) as object
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
    expect(Object.keys(out)).toEqual(['__proto__'])
  })

  it('honours toJSON and drops functions and symbols like JSON', () => {
    const value = { a: { toJSON: () => 'A' }, f: () => 1, s: Symbol('s') }
    expect(roundTrip(value)).toStrictEqual({ a: 'A' })
  })

  it('throws on cycles', () => {
    const a: Record<string, unknown> = {}
    a.self = a
    expect(() => serialize(a)).toThrow(TypeError)
  })

  it('throws on invalid JSON', () => {
    expect(() => deserialize('{')).toThrow(SyntaxError)
  })
})
