// @vitest-environment happy-dom
/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadZip, toZip } from '../../src/download/zip'
import { unzip } from '../unzip'

let clicks: string[]
let blobs: Blob[]

beforeEach(() => {
  clicks = []
  blobs = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return `blob:test/${blobs.length}`
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(this.download)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const files = [
  { name: 'docs/readme.txt', data: 'hello '.repeat(100), lastModified: new Date(2022, 1, 3) },
  { name: 'data.bin', data: new Uint8Array([0, 255]), lastModified: 0 },
]

describe('downloadZip', () => {
  it('saves the toZip archive as application/zip under a sanitized name', async () => {
    await expect(downloadZip(files, 'my:archive.zip')).resolves.toBeUndefined()
    expect(clicks).toEqual(['my_archive.zip'])
    expect(blobs).toHaveLength(1)
    expect(blobs[0]!.type).toBe('application/zip')
    const expected = Buffer.from(await (await toZip(files)).arrayBuffer())
    expect(Buffer.from(await blobs[0]!.arrayBuffer()).equals(expected)).toBe(true)
    expect((await unzip(blobs[0]!)).map((e) => e.name)).toEqual(['docs/readme.txt', 'data.bin'])
  })

  it('passes options through', async () => {
    await downloadZip(files, 'a.zip', { compress: false })
    expect((await unzip(blobs[0]!)).map((e) => e.method)).toEqual([0, 0])
  })

  it('rejects with signal.reason and downloads nothing when aborted before the start', async () => {
    const reason = new Error('stop')
    await expect(downloadZip(files, 'a.zip', { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    )
    expect(clicks).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('rejects with signal.reason and downloads nothing when aborted between entries', async () => {
    const ctl = new AbortController()
    const reason = new Error('stop')
    const first = new Blob(['x'])
    const stream = first.stream.bind(first)
    vi.spyOn(first, 'stream').mockImplementation(() =>
      stream().pipeThrough(new TransformStream({ flush: () => ctl.abort(reason) })),
    )
    const run = downloadZip([{ name: 'a', data: first }, ...files], 'a.zip', { signal: ctl.signal })
    await expect(run).rejects.toBe(reason)
    expect(clicks).toEqual([])
  })

  it('rejects limit errors without downloading', async () => {
    class Huge extends Blob {
      override get size() {
        return 2 ** 32
      }
    }
    await expect(downloadZip([{ name: 'a', data: new Huge() }], 'a.zip')).rejects.toThrow(
      RangeError,
    )
    expect(clicks).toEqual([])
  })
})
