// The value codec of the async store (ADR 18): serialize → UTF-8 → deflate-raw (flag 1) →
// AES-GCM (flag 2). A codec record always has `c` (its flags, possibly 0); a record without `c`
// holds the value as is.
import { StashError } from '../shared/errors'
import { deserialize as fromJSON, serialize as toJSON } from '../shared/serialize'
import type { AsyncStoreOptions } from './types'

/** Encodes the value of full key `k` to the bytes stored in `d` and the flags stored in `c`. */
export type Encode = (v: unknown, k: string) => Promise<[d: Uint8Array, c: number]>
/** Decodes the `d` of a record of full key `k` with flags `c`. */
export type Decode = (d: unknown, c: number, k: string) => Promise<unknown>

/** A stream of `b`'s bytes through a compression or decompression stream. */
const pipe = (b: Uint8Array, s: CompressionStream | DecompressionStream): ReadableStream =>
  new Response(b as BodyInit).body!.pipeThrough(s)

/** AES-GCM parameters: 128-bit tag (the default), the full key name as additional data. */
const gcm = (iv: BufferSource, k: string): AesGcmParams => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(k),
})

/**
 * The encoder (`undefined` when neither `compress` nor `encrypt` is on) and the decoder for the
 * store's options. Every store decodes, so records are read by their own flags.
 *
 * Failures the store reports as `unavailable` (a key provider that rejects, no WebCrypto when
 * writing) reject with a `StashError`; anything else from `decode` means a corrupt record.
 */
export const codec = ({
  compress,
  encrypt,
  serialize = toJSON,
  deserialize = fromJSON,
}: Pick<AsyncStoreOptions<{}>, 'compress' | 'encrypt' | 'serialize' | 'deserialize'>): [
  Encode | undefined,
  Decode,
] => {
  let cached: Promise<CryptoKey> | undefined

  /** WebCrypto and the key: called once, cached; a failure is retried on the next call (Q39). */
  const aes = async (k: string): Promise<[SubtleCrypto, CryptoKey]> => {
    // Missing in insecure contexts. `decode` reads that as corrupt, `encode` fails closed (Q40).
    const subtle = globalThis.crypto?.subtle
    if (!subtle || !encrypt) throw new TypeError('[frontstash] no key')
    const { key } = encrypt
    try {
      return [subtle, await (cached ??= (async () => (typeof key == 'function' ? key() : key))())]
    } catch (cause) {
      cached = undefined
      throw new StashError('unavailable', k, { cause })
    }
  }

  const encode: Encode = async (v, k) => {
    // JSON would silently turn binary data into `{}` (Q36).
    if (v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
      throw new TypeError('[frontstash] binary value under a codec')
    }
    let d = new TextEncoder().encode(serialize(v))
    let c = 0
    if (compress && d.length >= ((compress as { minSize?: number }).minSize ?? 1024)) {
      try {
        const z = pipe(d, new CompressionStream('deflate-raw'))
        d = new Uint8Array(await new Response(z).arrayBuffer())
        c = 1
      } catch {
        // No CompressionStream, or no 'deflate-raw' (Chrome < 103): store it uncompressed.
      }
    }
    if (encrypt) {
      let iv: Uint8Array<ArrayBuffer>, ct: ArrayBuffer
      try {
        const [subtle, key] = await aes(k)
        iv = crypto.getRandomValues(new Uint8Array(12))
        ct = await subtle.encrypt(gcm(iv, k), key, d as BufferSource)
      } catch (cause) {
        // Never fall back to plaintext: the store reports it and writes nothing (Q40).
        throw cause instanceof StashError ? cause : new StashError('unavailable', k, { cause })
      }
      d = new Uint8Array(12 + ct.byteLength)
      d.set(iv)
      d.set(new Uint8Array(ct), 12)
      c |= 2
    }
    return [d, c]
  }

  const decode: Decode = async (d, c, k) => {
    if (c > 3) throw new TypeError(`[frontstash] codec flags ${c}`)
    let b = d as Uint8Array<ArrayBuffer>
    if (c & 2) {
      // `aes` comes first: a missing WebCrypto makes the record corrupt, not the key unavailable.
      const [subtle, key] = await aes(k)
      b = new Uint8Array(await subtle.decrypt(gcm(b.subarray(0, 12), k), key, b.subarray(12)))
    }
    return deserialize(
      await new Response(
        c & 1 ? pipe(b, new DecompressionStream('deflate-raw')) : (b as BodyInit),
      ).text(),
    )
  }

  return [compress || encrypt ? encode : undefined, decode]
}
