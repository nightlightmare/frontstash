// Minimal ZIP writer (APPNOTE 6.3): local headers, central directory and end record. No ZIP64,
// no data descriptors: each entry is read once to learn its CRC-32 and compressed size, then
// its header is written in front of it. Shared by `toZip` and `toXLSX` (ADR 22).

/** One archive entry: a final (already normalized) path, its data and a modification time in ms. */
export interface ZipItem {
  name: string
  data: string | Blob | ArrayBuffer | ArrayBufferView
  time: number
}

let table: Int32Array | undefined

/** CRC-32 (IEEE 802.3) of `bytes`, continuing from `crc`; the table is built on first use. */
export function crc32(bytes: Uint8Array, crc = 0): number {
  if (!table) {
    table = new Int32Array(256)
    for (let n = 0, c, k; n < 256; table[n++] = c)
      for (c = n, k = 8; k--;) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  crc = ~crc
  for (const b of bytes) crc = table[(crc ^ b) & 255]! ^ (crc >>> 8)
  return ~crc >>> 0
}

// Every size, offset and count must stay below its field's ZIP64 marker (0xFFFF or 0xFFFFFFFF).
// 16-bit values are passed multiplied by 65 536, so one check covers both widths.
function limit(n: number): void {
  if (n >= 0xffffffff) throw new RangeError('frontstash: ZIP over 65535 entries or 4 GiB')
}

/** `n` bytes of `v`, little-endian (`n` > 4 pads with zeros). */
const le = (v: number, n = 4): number[] =>
  Array.from({ length: n }, (_, i) => (v >>> (i * 8)) & 255)

/** MS-DOS date (high 16 bits) and time (low 16 bits) in local time, clamped to 1980–2107. */
export function dosTime(ms: number): number {
  const d = new Date(ms)
  const y = d.getFullYear()
  return !(y > 1979)
    ? 0x210000 // 1980-01-01 00:00:00 (also for an invalid time)
    : y > 2107
      ? 0xff9fbf7d // 2107-12-31 23:59:58
      : (((y - 1980) << 25) |
          ((d.getMonth() + 1) << 21) |
          (d.getDate() << 16) |
          (d.getHours() << 11) |
          (d.getMinutes() << 5) |
          (d.getSeconds() >> 1)) >>>
        0
}

/**
 * Builds a ZIP archive. Each entry is deflated (`deflate-raw` through `CompressionStream`) when
 * `compress` is on, the API is available and the result is smaller, else stored. Stored Blob data
 * goes into the output by reference, not copied. `signal` is checked between entries and while
 * data is read; an abort rejects with `signal.reason`.
 */
export async function writeZip(
  items: ZipItem[],
  compress: boolean,
  signal?: AbortSignal,
): Promise<Blob> {
  const parts: BlobPart[] = []
  const dir: number[] = []
  let offset = 0
  limit(items.length * 65536)
  for (const { name, data, time } of items) {
    signal?.throwIfAborted()
    const raw = data instanceof Blob ? data : new Blob([data as BlobPart])
    const n = new TextEncoder().encode(name)
    limit(raw.size)
    limit(n.length * 65536)
    let crc = 0
    let z: Blob | void
    let cs: CompressionStream | false | undefined
    try {
      // Throws when the API or the format is missing (older runtimes): store instead.
      cs = compress && new CompressionStream('deflate-raw')
    } catch {}
    try {
      const s = raw.stream().pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            crc = crc32(chunk, crc)
            out.enqueue(chunk)
          },
        }),
        { signal } as StreamPipeOptions,
      )
      // Entries are read one at a time on purpose: one stream open at once, output in order.
      // oxlint-disable-next-line no-await-in-loop
      z = await (cs
        ? new Response(s.pipeThrough(cs as TransformStream)).blob()
        : s.pipeTo(new WritableStream()))
    } catch (e) {
      // Some engines report an errored body as a generic TypeError: prefer the abort reason.
      signal?.throwIfAborted()
      throw e
    }
    const body = z && z.size < raw.size ? z : raw
    // Version needed 2.0, flag bit 11 (UTF-8 name), method, DOS time, CRC, sizes, name length,
    // no extra field: shared by the local header and the central directory header.
    const common = [
      20,
      0,
      0,
      8,
      body === raw ? 0 : 8,
      0,
      ...le(dosTime(time)),
      ...le(crc),
      ...le(body.size),
      ...le(raw.size),
      ...le(n.length), // name length and an empty extra field length
    ]
    // Central header: version made by 2.0, no comment, disk 0, no attributes, local header offset.
    dir.push(0x50, 0x4b, 1, 2, 20, 0, ...common, ...le(0, 10), ...le(offset), ...n)
    const local = new Uint8Array([0x50, 0x4b, 3, 4, ...common, ...n])
    parts.push(local, body)
    limit((offset += local.length + body.size))
  }
  signal?.throwIfAborted()
  limit(offset + dir.length)
  return new Blob(
    [
      ...parts,
      new Uint8Array(dir),
      // End of central directory: disk numbers, entry counts, directory size and offset.
      new Uint8Array([
        0x50,
        0x4b,
        5,
        6,
        ...le(0),
        ...le(items.length * 65537), // the entry count twice: on this disk and in total
        ...le(dir.length),
        ...le(offset),
        0,
        0,
      ]),
    ],
    { type: 'application/zip' },
  )
}
