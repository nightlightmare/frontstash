// The value codec of the async store (ADR 18): serialize → UTF-8 → deflate-raw (flag 1).
// A codec record always has `c` (its flags, possibly 0); a record without `c` holds the value as is.
import { deserialize as fromJSON, serialize as toJSON } from '../shared/serialize'
import type { AsyncStoreOptions } from './types'

/** Encodes a value to the bytes stored in `d` and the flags stored in `c`. */
export type Encode = (v: unknown) => Promise<[d: Uint8Array, c: number]>

/** A stream of `b`'s bytes through a compression or decompression stream. */
const pipe = (b: Uint8Array, s: CompressionStream | DecompressionStream): ReadableStream =>
  new Response(b as BodyInit).body!.pipeThrough(s)

/** The encoder for the store's options, or `undefined` when no codec is on. */
export const codec = ({
  compress,
  serialize = toJSON,
}: Pick<AsyncStoreOptions<{}>, 'compress' | 'serialize'>): Encode | undefined =>
  compress
    ? async (v) => {
        // JSON would silently turn binary data into `{}` (Q36).
        if (v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
          throw new TypeError('[frontstash] binary value under a codec')
        }
        let d = new TextEncoder().encode(serialize(v))
        let c = 0
        if (d.length >= ((compress as { minSize?: number }).minSize ?? 1024)) {
          try {
            const z = pipe(d, new CompressionStream('deflate-raw'))
            d = new Uint8Array(await new Response(z).arrayBuffer())
            c = 1
          } catch {
            // No CompressionStream, or no 'deflate-raw' (Chrome < 103): store it uncompressed.
          }
        }
        return [d, c]
      }
    : undefined

/**
 * Decodes a codec record by its own flags. Rejects on unknown flags, damaged data and a compressed
 * record without `DecompressionStream`: the store reports all of them as corrupt.
 */
export const decode = async (
  d: unknown,
  c: number,
  deserialize: (s: string) => unknown = fromJSON,
): Promise<unknown> => {
  if (c > 1) throw new TypeError(`[frontstash] codec flags ${c}`)
  const b = d as Uint8Array
  return deserialize(
    await new Response(
      c ? pipe(b, new DecompressionStream('deflate-raw')) : (b as BodyInit),
    ).text(),
  )
}
