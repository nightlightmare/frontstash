/// <reference types="node" />
import * as fc from 'fast-check'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { toZip, type ZipEntry, type ZipOptions } from '../../src/download/zip'
import { dosTime } from '../../src/shared/zip'
import { unzip } from '../unzip'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const names = async (files: Iterable<ZipEntry | File>): Promise<string[]> =>
  (await unzip(await toZip(files))).map((e) => e.name)
const entry = (name: string): ZipEntry => ({ name, data: '' })

describe('toZip', () => {
  it('has the documented signature', () => {
    expectTypeOf(toZip).parameter(0).toEqualTypeOf<Iterable<ZipEntry | File>>()
    expectTypeOf(toZip).parameter(1).toEqualTypeOf<ZipOptions | undefined>()
    expectTypeOf(toZip).returns.toEqualTypeOf<Promise<Blob>>()
  })

  it('zips every kind of data, strings as UTF-8', async () => {
    const buf = new Uint8Array([9, 1, 2, 3, 9])
    const entries = await unzip(
      await toZip([
        { name: 'text.txt', data: 'Привет, мир' },
        { name: 'buffer.bin', data: buf.buffer },
        { name: 'view.bin', data: buf.subarray(1, 4) },
        { name: 'dataview.bin', data: new DataView(buf.buffer, 3, 2) },
        { name: 'blob.json', data: new Blob(['{"a":1}'], { type: 'application/json' }) },
        new File(['file body'], 'file.txt'),
      ]),
    )
    expect(entries.map((e) => [e.name, [...e.data]])).toEqual([
      ['text.txt', [...Buffer.from('Привет, мир')]],
      ['buffer.bin', [9, 1, 2, 3, 9]],
      ['view.bin', [1, 2, 3]],
      ['dataview.bin', [3, 9]],
      ['blob.json', [...Buffer.from('{"a":1}')]],
      ['file.txt', [...Buffer.from('file body')]],
    ])
  })

  it('accepts any iterable and returns an application/zip Blob', async () => {
    function* files() {
      yield entry('a')
      yield entry('b')
    }
    const zip = await toZip(files())
    expect(zip.type).toBe('application/zip')
    expect((await unzip(zip)).map((e) => e.name)).toEqual(['a', 'b'])
    expect(await names(new Set([entry('c')]))).toEqual(['c'])
    expect(await names([])).toEqual([])
  })

  describe('names', () => {
    it.each([
      ['../a', 'a'],
      ['../../etc/passwd', 'etc/passwd'],
      ['a\\b', 'a/b'],
      ['a\\..\\..\\b', 'a/b'],
      ['/x', 'x'],
      ['C:\\Windows\\x', 'C_/Windows/x'],
      ['./a/./b//c/', 'a/b/c'],
      ['CON', '_CON'],
      ['dir/aux.txt', 'dir/_aux.txt'],
      ['a:b?.txt', 'a_b_.txt'],
      ['trailing. /x', 'trailing/x'],
      ['', 'download'],
      ['..', 'download'],
      ['/./../', 'download'],
      ['Отчёт/データ 📊.csv', 'Отчёт/データ 📊.csv'],
    ])('normalizes %j to %j', async (name, expected) => {
      expect(await names([entry(name)])).toEqual([expected])
    })

    it('normalizes unicode to NFC and writes it as UTF-8', async () => {
      const [e] = await unzip(await toZip([entry('cafe\u0301/e\u0301.txt')]))
      expect(e!.name).toBe('café/é.txt')
      expect(e!.flags & 0x800).toBe(0x800)
    })

    it('suffixes repeated paths before the extension', async () => {
      expect(
        await names(
          [
            'a.txt',
            'a.txt',
            '../a.txt',
            'a (2).txt',
            'd/b.tar.gz',
            'd\\b.tar.gz',
            '.env',
            '.env',
          ].map(entry),
        ),
      ).toEqual([
        'a.txt',
        'a (2).txt',
        'a (3).txt',
        'a (2) (2).txt',
        'd/b.tar.gz',
        'd/b.tar (2).gz',
        '.env',
        '.env (2)',
      ])
      expect(await names(['dir.d/file', 'dir.d/file', 'x', 'x', 'x'].map(entry))).toEqual([
        'dir.d/file',
        'dir.d/file (2)',
        'x',
        'x (2)',
        'x (3)',
      ])
    })

    it('skips a suffix that is already taken', async () => {
      expect(await names(['a (2).txt', 'a.txt', 'a.txt'].map(entry))).toEqual([
        'a (2).txt',
        'a.txt',
        'a (3).txt',
      ])
    })

    it('never produces an unsafe or repeated path (property)', async () => {
      const segment = fc.oneof(
        fc.constantFrom('', '.', '..', ' ', 'CON', 'a.txt', 'a', 'é', 'e\u0301', ':', 'x.'),
        fc.string({ unit: 'grapheme', maxLength: 8 }),
      )
      const path = fc
        .tuple(fc.array(segment, { minLength: 1, maxLength: 4 }), fc.constantFrom('/', '\\'))
        .map(([s, sep]) => s.join(sep))
      await fc.assert(
        fc.asyncProperty(fc.array(path, { maxLength: 10 }), async (paths) => {
          const out = await names(paths.map(entry))
          expect(out).toHaveLength(paths.length)
          expect(new Set(out).size).toBe(out.length)
          for (const name of out) {
            expect(name).not.toMatch(/\\|^\/|\/$|\/\//)
            for (const s of name.split('/')) {
              // oxlint-disable-next-line no-control-regex
              expect(s).not.toMatch(/^\.\.?$|^\s|[\s.]$|[<>:"|?*\0-\x1f]/)
              expect(s.normalize('NFC')).toBe(s)
            }
          }
        }),
        { numRuns: 100 },
      )
    }, 30_000)
  })

  describe('timestamps', () => {
    const at = new Date(2021, 5, 7, 8, 9, 10)

    it('uses lastModified as a Date or a number', async () => {
      const entries = await unzip(
        await toZip([
          { name: 'a', data: '', lastModified: at },
          { name: 'b', data: '', lastModified: at.getTime() },
        ]),
      )
      expect(entries.map((e) => e.dosTime)).toEqual([dosTime(+at), dosTime(+at)])
    })

    it('uses File.lastModified', async () => {
      const [e] = await unzip(await toZip([new File(['x'], 'f.txt', { lastModified: +at })]))
      expect(e!.dosTime).toBe(dosTime(+at))
    })

    it('defaults to now', async () => {
      vi.useFakeTimers({ now: at, toFake: ['Date'] })
      const [e] = await unzip(await toZip([entry('a')]))
      expect(e!.dosTime).toBe(dosTime(+at))
    })

    it('clamps times before 1980 and after 2107', async () => {
      const entries = await unzip(
        await toZip([
          { name: 'a', data: '', lastModified: new Date(1970, 0, 1) },
          { name: 'b', data: '', lastModified: 0 },
          { name: 'c', data: '', lastModified: new Date(2200, 0, 1) },
          new File([], 'd', { lastModified: -1 }),
        ]),
      )
      expect(entries.map((e) => e.dosTime)).toEqual([0x210000, 0x210000, 0xff9fbf7d, 0x210000])
    })
  })

  describe('compression', () => {
    const big = { name: 'big.txt', data: 'abcdef'.repeat(500) }
    const tiny = { name: 'tiny.txt', data: 'ab' }

    it('deflates entries that get smaller and stores the rest', async () => {
      const entries = await unzip(await toZip([big, tiny]))
      expect(entries.map((e) => e.method)).toEqual([8, 0])
      expect(entries[0]!.data.toString()).toBe(big.data)
    })

    it('stores everything with compress: false', async () => {
      const entries = await unzip(await toZip([big, tiny], { compress: false }))
      expect(entries.map((e) => e.method)).toEqual([0, 0])
    })

    it('stores everything when CompressionStream is missing', async () => {
      vi.stubGlobal('CompressionStream', undefined)
      const entries = await unzip(await toZip([big, tiny]))
      expect(entries.map((e) => e.method)).toEqual([0, 0])
      expect(entries[0]!.data.toString()).toBe(big.data)
    })
  })

  describe('limits', () => {
    it('rejects more than 65 535 entries with a RangeError', async () => {
      const many = Array.from({ length: 65536 }, (_, i) => entry(`${i}`))
      await expect(toZip(many)).rejects.toThrow(RangeError)
    }, 30_000)

    it('rejects an entry of 4 GiB', async () => {
      class Huge extends Blob {
        override get size() {
          return 2 ** 32
        }
      }
      await expect(toZip([{ name: 'a', data: new Huge() }])).rejects.toThrow(RangeError)
    })
  })

  describe('signal', () => {
    const reason = new DOMException('stop', 'AbortError')

    it('rejects with the reason of an already aborted signal without reading', async () => {
      const data = new Blob(['x'])
      const read = vi.spyOn(data, 'stream')
      await expect(
        toZip([{ name: 'a', data }], { signal: AbortSignal.abort(reason) }),
      ).rejects.toBe(reason)
      expect(read).not.toHaveBeenCalled()
    })

    it('rejects between entries', async () => {
      const ctl = new AbortController()
      const second = new Blob(['y'])
      const read = vi.spyOn(second, 'stream')
      const first = new Blob(['x'])
      const stream = first.stream.bind(first)
      vi.spyOn(first, 'stream').mockImplementation(() =>
        stream().pipeThrough(new TransformStream({ flush: () => ctl.abort(reason) })),
      )
      await expect(
        toZip(
          [
            { name: 'a', data: first },
            { name: 'b', data: second },
          ],
          { signal: ctl.signal },
        ),
      ).rejects.toBe(reason)
      expect(read).not.toHaveBeenCalled()
    })

    it('rejects a synchronous error from the iterable as a rejection', async () => {
      const files = {
        [Symbol.iterator]() {
          throw new TypeError('not iterable')
        },
      }
      await expect(toZip(files)).rejects.toThrow('not iterable')
    })
  })
})
