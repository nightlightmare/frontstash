// The async store codec on its own (docs/spec.md §4.1 "Codecs", ADR 18).
import * as fc from 'fast-check'
import { inflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { codec as make, type Encode } from '../../src/storage/codec'
import { serialize } from '../../src/shared/serialize'

afterEach(() => vi.unstubAllGlobals())

const text = (b: Uint8Array): string => new TextDecoder().decode(b)

const K = 'ns:key'
type Opts = Parameters<typeof make>[0]
/** The encoder for `o`, bound to the full key `K`. */
const codec = (o: Opts): ((v: unknown) => ReturnType<Encode>) | undefined => {
  const encode = make(o)[0]
  return encode && ((v) => encode(v, K))
}
/** The decoder of a store with `deserialize` and no `encrypt`, for the full key `K`. */
const decode = (d: unknown, c: number, deserialize?: (s: string) => unknown): Promise<unknown> =>
  make(deserialize ? { deserialize } : {})[1](d, c, K)
const big = { list: Array.from({ length: 200 }, (_, i) => ({ id: i, name: 'item' })) }

describe('codec', () => {
  it('is off without compress', () => {
    expect(codec({})).toBeUndefined()
    expect(codec({ compress: false })).toBeUndefined()
  })

  it('stores small values as uncompressed UTF-8 typed JSON with the flag clear', async () => {
    const enc = codec({ compress: true })!
    const value = { at: new Date(0), n: 1n, s: 'Привет' }
    const [d, c] = await enc(value)
    expect(c).toBe(0)
    expect(d).toBeInstanceOf(Uint8Array)
    expect(text(d)).toBe(serialize(value))
    expect(await decode(d, c)).toStrictEqual(value)
  })

  it('compresses with deflate-raw from 1024 bytes by default', async () => {
    const enc = codec({ compress: true })!
    const exact = 'x'.repeat(1022) // `"x…x"`: 1024 bytes of JSON
    const [d, c] = await enc(exact)
    expect(c).toBe(1)
    expect(d.length).toBeLessThan(100)
    expect(inflateRawSync(d).toString()).toBe(JSON.stringify(exact))
    expect(await decode(d, c)).toBe(exact)
    expect((await enc('x'.repeat(1021)))[1]).toBe(0)
  })

  it('takes minSize in UTF-8 bytes, not characters', async () => {
    const enc = codec({ compress: { minSize: 10 } })!
    // 4 Cyrillic letters: 6 characters of JSON, 10 bytes of UTF-8.
    expect((await enc('ЖЖЖЖ'))[1]).toBe(1)
    expect((await enc('ЖЖЖ'))[1]).toBe(0)
    expect((await codec({ compress: {} })!('x'.repeat(1022)))[1]).toBe(1)
    expect((await codec({ compress: { minSize: 0 } })!(''))[1]).toBe(1)
  })

  it('compresses large values well', async () => {
    const [d, c] = await codec({ compress: true })!(big)
    expect(c).toBe(1)
    expect(d.length * 10).toBeLessThan(serialize(big).length)
    expect(await decode(d, c)).toStrictEqual(big)
  })

  it('writes uncompressed without CompressionStream or deflate-raw support', async () => {
    const enc = codec({ compress: { minSize: 0 } })!
    vi.stubGlobal('CompressionStream', undefined)
    let [d, c] = await enc(big)
    expect(c).toBe(0)
    expect(await decode(d, c)).toStrictEqual(big)

    // Chrome 80–102 have CompressionStream but no 'deflate-raw'.
    vi.stubGlobal('CompressionStream', function CompressionStream() {
      throw new TypeError('Unsupported compression format')
    })
    ;[d, c] = await enc(big)
    expect(c).toBe(0)
    expect(text(d)).toBe(serialize(big))
  })

  it('fails to decode a compressed record without DecompressionStream', async () => {
    const [d, c] = await codec({ compress: true })!(big)
    vi.stubGlobal('DecompressionStream', undefined)
    await expect(decode(d, c)).rejects.toThrow(Error)
    // Uncompressed records still decode.
    const [d0, c0] = await codec({ compress: true })!('small')
    expect(await decode(d0, c0)).toBe('small')
  })

  it('rejects unknown flags and damaged data', async () => {
    const [d] = await codec({ compress: true })!('small')
    await expect(decode(d, 4)).rejects.toThrow('[frontstash] codec flags 4')
    // An encrypted record where no key is configured.
    await expect(decode(d, 2)).rejects.toThrow(TypeError)
    await expect(decode(d, 1)).rejects.toThrow(Error)
    await expect(decode(Uint8Array.of(0x7b), 0)).rejects.toThrow(SyntaxError)
    await expect(decode('not bytes', 0)).rejects.toThrow(SyntaxError)
  })

  it('uses a custom serialize and deserialize', async () => {
    const serializeFn = vi.fn<(v: unknown) => string>((v) => `<${String(v)}>`)
    const deserializeFn = vi.fn<(s: string) => unknown>((s) => s.slice(1, -1))
    const enc = codec({ compress: true, serialize: serializeFn })!
    const [d, c] = await enc('hi')
    expect(serializeFn).toHaveBeenCalledWith('hi')
    expect(text(d)).toBe('<hi>')
    expect(await decode(d, c, deserializeFn)).toBe('hi')
    expect(deserializeFn).toHaveBeenCalledWith('<hi>')
  })

  it.each([
    ['Blob', new Blob(['x'])],
    ['ArrayBuffer', new ArrayBuffer(1)],
    ['Uint8Array', new Uint8Array(1)],
    ['DataView', new DataView(new ArrayBuffer(1))],
  ])('rejects a top-level %s with a TypeError', async (_, value) => {
    await expect(codec({ compress: true })!(value)).rejects.toThrow(TypeError)
  })
})

// Values the default serializer keeps (ADR 10): JSON plus Date, Map, Set, BigInt and undefined
// inside objects. NaN, ±Infinity and -0 are not JSON numbers.
const { value } = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: 'small', withCrossShrink: true }, tie('leaf'), tie('node')),
  node: fc.oneof(
    fc.array(fc.oneof(tie('value'), fc.constant(undefined))),
    fc.dictionary(fc.string(), fc.oneof(tie('value'), fc.constant(undefined)), {
      noNullPrototype: true,
    }),
    fc.array(fc.tuple(tie('value'), tie('value'))).map((e) => new Map(e)),
    fc.array(tie('value')).map((v) => new Set(v)),
  ),
  leaf: fc.oneof(
    fc.string({ unit: 'binary' }),
    fc.double({ noNaN: true, noDefaultInfinity: true }).map((n) => n || 0),
    fc.boolean(),
    fc.constant(null),
    fc.bigInt(),
    fc.date(),
  ),
}))

describe('codec properties', () => {
  it('encode → decode is the identity, compressed or not', async () => {
    await fc.assert(
      fc.asyncProperty(value, fc.nat(64), async (v, minSize) => {
        const [d, c] = await codec({ compress: { minSize } })!(v)
        expect(await decode(d, c)).toStrictEqual(v)
      }),
      { numRuns: 300 },
    )
  })

  it('encrypt → decrypt is the identity, and the ciphertext never holds the plaintext', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 128 }, false, [
      'encrypt',
      'decrypt',
    ])
    const [encodeBoth, decodeBoth] = make({ encrypt: { key }, compress: { minSize: 64 } })
    const [encodeOnly, decodeOnly] = make({ encrypt: { key } })
    await fc.assert(
      fc.asyncProperty(value, async (v) => {
        const plain = new TextEncoder().encode(serialize(v))
        const pairs = [
          [encodeOnly!, decodeOnly],
          [encodeBoth!, decodeBoth],
        ] as const
        await Promise.all(
          pairs.map(async ([enc, dec]) => {
            const [d, c] = await enc(v, K)
            expect(c & 2).toBe(2)
            // Below 8 bytes a chance match in random-looking bytes is not negligible.
            expect(plain.length < 8 || !contains(d, plain)).toBe(true)
            expect(await dec(d, c, K)).toStrictEqual(v)
          }),
        )
      }),
      { numRuns: 200 },
    )
  })
})

/** Whether `needle` occurs in `hay` as a byte sequence. */
function contains(hay: Uint8Array, needle: Uint8Array): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer
    return true
  }
  return false
}
