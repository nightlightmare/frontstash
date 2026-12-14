/// <reference types="node" />
import { crc32 as zlibCrc32 } from 'node:zlib'
import * as fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { crc32, dosTime, writeZip, type ZipItem } from '../src/shared/zip'
import { unzip } from './unzip'

afterEach(() => {
  vi.unstubAllGlobals()
})

const bytes = async (blob: Blob): Promise<number[]> => [...new Uint8Array(await blob.arrayBuffer())]
const t0 = new Date(2020, 0, 2, 3, 4, 6).getTime()

/** A Blob that claims `size` bytes but streams only `content` (for limit tests). */
class FakeSize extends Blob {
  constructor(
    private readonly fake: number,
    content = 'x',
  ) {
    super([content])
  }
  override get size(): number {
    return this.fake
  }
}

// Local header 31 bytes + data, central header 47 bytes.
const item = (size: number) => [{ name: 'a', data: new FakeSize(size), time: 0 }]

/** A Blob whose stream calls `onPull` before each of `chunks` chunks. */
class Chunked extends Blob {
  constructor(
    private readonly chunks: number,
    private readonly onPull: (i: number) => void,
  ) {
    super([new Uint8Array(chunks)])
  }
  override stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    let i = 0
    return new ReadableStream({
      pull: (c) => {
        this.onPull(i)
        if (i++ === this.chunks) c.close()
        else c.enqueue(new Uint8Array(1))
      },
    })
  }
}

describe('crc32', () => {
  it('matches known values and zlib', () => {
    expect(crc32(new Uint8Array())).toBe(0)
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(new TextEncoder().encode('hi'))).toBe(0xd8932aac)
  })

  it('continues across chunks', () => {
    const all = new TextEncoder().encode('hello, world')
    expect(crc32(all.subarray(5), crc32(all.subarray(0, 5)))).toBe(crc32(all))
  })

  it('equals zlib.crc32 for any bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 512 }), (data) => {
        expect(crc32(data)).toBe(zlibCrc32(data))
      }),
    )
  })
})

describe('dosTime', () => {
  it('packs local date and time, seconds halved', () => {
    // 2020-01-02 03:04:06 → date (40 << 9) | (1 << 5) | 2, time (3 << 11) | (4 << 5) | 3.
    expect(dosTime(t0)).toBe((0x5022 << 16) | 0x1883)
    expect(dosTime(new Date(2020, 0, 2, 3, 4, 7).getTime())).toBe(dosTime(t0))
  })

  it('clamps to 1980-01-01 00:00:00 and 2107-12-31 23:59:58', () => {
    const min = 0x00210000
    const max = 0xff9fbf7d
    expect(dosTime(new Date(1980, 0, 1).getTime())).toBe(min)
    expect(dosTime(new Date(1979, 11, 31, 23, 59, 59).getTime())).toBe(min)
    expect(dosTime(0)).toBe(min)
    expect(dosTime(-1e15)).toBe(min)
    expect(dosTime(NaN)).toBe(min)
    expect(dosTime(new Date(2107, 11, 31, 23, 59, 59).getTime())).toBe(max)
    expect(dosTime(new Date(2108, 0, 1).getTime())).toBe(max)
    expect(dosTime(8.64e15)).toBe(max)
  })
})

describe('writeZip', () => {
  it('writes the exact bytes of a stored entry', async () => {
    const zip = await writeZip([{ name: 'a.txt', data: 'hi', time: t0 }], false)
    expect(zip.type).toBe('application/zip')
    const common = [
      [0x14, 0, 0, 0x08, 0, 0], // version needed 2.0, UTF-8 flag, stored
      [0x83, 0x18, 0x22, 0x50], // DOS time, date
      [0xac, 0x2a, 0x93, 0xd8], // CRC-32 of "hi"
      [2, 0, 0, 0, 2, 0, 0, 0], // sizes
      [5, 0, 0, 0], // name length, extra length
    ].flat()
    const name = [...Buffer.from('a.txt')]
    expect(await bytes(zip)).toEqual(
      [
        [0x50, 0x4b, 3, 4, ...common, ...name, 0x68, 0x69],
        [0x50, 0x4b, 1, 2, 0x14, 0, ...common, ...Array(10).fill(0), 0, 0, 0, 0, ...name],
        [0x50, 0x4b, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, 51, 0, 0, 0, 37, 0, 0, 0, 0, 0],
      ].flat(),
    )
  })

  it('writes an empty archive', async () => {
    expect(await bytes(await writeZip([], true))).toEqual([0x50, 0x4b, 5, 6, ...Array(18).fill(0)])
  })

  it('deflates when it makes an entry smaller', async () => {
    const data = 'abc'.repeat(1000)
    const [entry] = await unzip(await writeZip([{ name: 'a', data, time: t0 }], true))
    expect(entry!.method).toBe(8)
    expect(entry!.compressedSize).toBeLessThan(100)
    expect(entry!.data.toString()).toBe(data)
  })

  it('stores data that deflate does not shrink, and empty data', async () => {
    const entries = await unzip(
      await writeZip(
        [
          { name: 'a', data: 'xy', time: t0 },
          { name: 'b', data: '', time: t0 },
        ],
        true,
      ),
    )
    expect(entries.map((e) => [e.method, e.compressedSize])).toEqual([
      [0, 2],
      [0, 0],
    ])
  })

  it('stores everything with compress off', async () => {
    const [entry] = await unzip(
      await writeZip([{ name: 'a', data: 'a'.repeat(999), time: 0 }], false),
    )
    expect(entry!.method).toBe(0)
    expect(entry!.compressedSize).toBe(999)
  })

  it('stores when CompressionStream is missing or does not know deflate-raw', async () => {
    const data = 'a'.repeat(999)
    vi.stubGlobal('CompressionStream', undefined)
    expect((await unzip(await writeZip([{ name: 'a', data, time: 0 }], true)))[0]!.method).toBe(0)
    vi.stubGlobal(
      'CompressionStream',
      vi.fn(() => {
        throw new TypeError('unsupported format')
      }),
    )
    expect((await unzip(await writeZip([{ name: 'a', data, time: 0 }], true)))[0]!.method).toBe(0)
  })

  it('puts stored Blob data into the archive by reference', async () => {
    const parts: BlobPart[][] = []
    const RealBlob = Blob
    vi.stubGlobal(
      'Blob',
      class extends RealBlob {
        constructor(p?: BlobPart[], o?: BlobPropertyBag) {
          super(p, o)
          if (o?.type === 'application/zip') parts.push(p!)
        }
      },
    )
    const blob = new Blob(['x'.repeat(10)])
    await writeZip([{ name: 'a', data: blob, time: 0 }], false)
    expect(parts[0]).toContain(blob)
  })

  it('writes UTF-8 names with flag bit 11', async () => {
    const [entry] = await unzip(
      await writeZip([{ name: 'папка/файл 📊.txt', data: '', time: 0 }], true),
    )
    expect(entry!.name).toBe('папка/файл 📊.txt')
    expect(entry!.flags).toBe(0x800)
  })

  describe('limits', () => {
    it('rejects more than 65 535 entries before reading any', async () => {
      const items = Array.from<ZipItem>({ length: 65536 })
      await expect(writeZip(items, true)).rejects.toThrow(RangeError)
    })

    it('rejects an entry of 4 GiB or more before reading it', async () => {
      const data = new FakeSize(0xffffffff)
      const read = vi.spyOn(data, 'stream')
      await expect(writeZip([{ name: 'a', data, time: 0 }], false)).rejects.toThrow(RangeError)
      expect(read).not.toHaveBeenCalled()
      await expect(
        writeZip([{ name: 'a', data: new FakeSize(0xfffffffe), time: 0 }], false),
      ).rejects.toThrow(RangeError)
    })

    it('rejects an archive that reaches 4 GiB', async () => {
      const items = [1, 2].map((i) => ({ name: `${i}`, data: new FakeSize(2 ** 31), time: 0 }))
      await expect(writeZip(items, false)).rejects.toThrow(RangeError)
    })

    it('rejects a central directory that pushes the archive to 4 GiB', async () => {
      await expect(writeZip(item(0xffffffff - 78), false)).rejects.toThrow(RangeError)
      await expect(writeZip(item(0xffffffff - 79), false)).resolves.toBeInstanceOf(Blob)
    })

    it('rejects names of 65 535 UTF-8 bytes or more', async () => {
      await expect(
        writeZip([{ name: 'é'.repeat(32768), data: '', time: 0 }], true),
      ).rejects.toThrow(RangeError)
      const [entry] = await unzip(
        await writeZip([{ name: 'a'.repeat(65534), data: '', time: 0 }], true),
      )
      expect(entry!.name).toHaveLength(65534)
    })
  })

  describe('signal', () => {
    const reason = new Error('stop')

    it('rejects with the reason of an already aborted signal', async () => {
      await expect(writeZip([], true, AbortSignal.abort(reason))).rejects.toBe(reason)
    })

    it('rejects between entries', async () => {
      const ctl = new AbortController()
      const items: ZipItem[] = [
        { name: 'a', data: 'a', time: 0 },
        {
          get name() {
            ctl.abort(reason)
            return 'b'
          },
          data: 'b',
          time: 0,
        },
      ]
      await expect(writeZip(items, true, ctl.signal)).rejects.toBe(reason)
    })

    it('rejects after the last entry', async () => {
      const ctl = new AbortController()
      const data = new Chunked(1, (i) => i === 1 && queueMicrotask(() => ctl.abort(reason)))
      const zip = writeZip([{ name: 'a', data, time: 0 }], false, ctl.signal)
      await expect(zip).rejects.toBe(reason)
    })

    it.each([true, false])('rejects while reading data (compress: %s)', async (compress) => {
      const ctl = new AbortController()
      const pulls: number[] = []
      const data = new Chunked(100, (i) => {
        pulls.push(i)
        if (i === 3) ctl.abort(reason)
      })
      await expect(writeZip([{ name: 'a', data, time: 0 }], compress, ctl.signal)).rejects.toBe(
        reason,
      )
      expect(pulls.length).toBeLessThan(10)
    })

    it('passes other read errors through', async () => {
      const error = new Error('read failed')
      const data = new Chunked(5, (i) => {
        if (i === 2) throw error
      })
      await expect(
        writeZip([{ name: 'a', data, time: 0 }], true, new AbortController().signal),
      ).rejects.toBe(error)
    })
  })

  it('round-trips any entries (property)', async () => {
    const data = fc.oneof(
      fc.string({ unit: 'grapheme', maxLength: 200 }),
      fc.uint8Array({ maxLength: 300 }),
      fc.tuple(fc.string({ minLength: 1, maxLength: 4 }), fc.nat(400)).map(([s, n]) => s.repeat(n)),
    )
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.string({ unit: 'grapheme', minLength: 1, maxLength: 30 }), {
          maxLength: 8,
        }),
        fc.array(data, { minLength: 8, maxLength: 8 }),
        fc.boolean(),
        async (names, datas, compress) => {
          const items = names.map((name, i) => ({ name, data: datas[i]!, time: t0 }))
          const entries = await unzip(await writeZip(items, compress))
          expect(entries.map((e) => e.name)).toEqual(names)
          entries.forEach((e, i) => {
            const d = datas[i]!
            expect(e.data.equals(typeof d === 'string' ? Buffer.from(d) : Buffer.from(d))).toBe(
              true,
            )
            expect(e.crc).toBe(zlibCrc32(e.data))
            expect(e.dosTime).toBe(dosTime(t0))
            expect(compress || e.method === 0).toBe(true)
          })
        },
      ),
      { numRuns: 60 },
    )
  }, 30_000)
})
