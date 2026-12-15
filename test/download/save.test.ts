// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveStream } from '../../src/download/save'

type Chunk = string | Uint8Array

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
  delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
})

const enc = new TextEncoder()

/** A source that yields `chunks`, then waits forever when `hang` is set; `cancel` is a spy. */
function source(chunks: Chunk[], hang = false) {
  const cancel = vi.fn<(reason: unknown) => void>()
  let i = 0
  const stream = new ReadableStream<Chunk>({
    pull(ctl) {
      if (i < chunks.length) ctl.enqueue(chunks[i++]!)
      else if (hang) return new Promise(() => {})
      else ctl.close()
    },
    cancel,
  })
  return { stream, cancel }
}

/**
 * Mocks `showSaveFilePicker` with a writable that behaves like `FileSystemWritableFileStream`:
 * strings are written as UTF-8, bytes are kept only when the stream closes (the swap file is
 * committed on `close`), and `abort` discards them.
 */
function mockPicker(opts: { failAt?: number; onWrite?: (n: number) => void } = {}) {
  const written: number[] = []
  const state = { committed: undefined as Uint8Array | undefined, aborted: undefined as unknown }
  const writable = new WritableStream<Chunk>({
    write(chunk) {
      if (written.length === opts.failAt) throw new Error('disk full')
      written.push(...(typeof chunk === 'string' ? enc.encode(chunk) : chunk))
      opts.onWrite?.(written.length)
    },
    close() {
      state.committed = new Uint8Array(written)
    },
    abort(reason) {
      state.aborted = reason
    },
  })
  const handle = {
    createWritable: vi.fn<() => Promise<WritableStream<Chunk>>>(async () => writable),
  }
  const picker = vi.fn<(opts: unknown) => Promise<typeof handle>>(async () => handle)
  Object.assign(window, { showSaveFilePicker: picker })
  return { picker, handle, state, written }
}

function rejectPicker(error: unknown) {
  const picker = vi.fn<() => Promise<never>>(async () => {
    throw error
  })
  Object.assign(window, { showSaveFilePicker: picker })
  return picker
}

const dom = (name: string) => new DOMException('x', name)

describe('saveStream with the File System Access API', () => {
  it('pipes byte and string chunks into the picked file and resolves "saved"', async () => {
    const { picker, state } = mockPicker()
    const { stream } = source([
      new Uint8Array([0xef, 0xbb, 0xbf]),
      'id,имя\r\n',
      new Uint8Array([49]),
    ])
    await expect(saveStream(stream, 'orders.csv')).resolves.toBe('saved')
    expect(picker).toHaveBeenCalledTimes(1)
    expect(state.committed).toEqual(
      new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('id,имя\r\n'), 49]),
    )
    expect(state.aborted).toBeUndefined()
    expect(clicks).toEqual([])
  })

  it('calls the picker synchronously, before any microtask', () => {
    let ticked = false
    queueMicrotask(() => (ticked = true))
    const seen: boolean[] = []
    const { picker } = mockPicker()
    picker.mockImplementationOnce(async () => {
      seen.push(ticked)
      throw dom('AbortError')
    })
    void saveStream(source(['a']).stream, 'a.txt')
    expect(picker).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([false])
  })

  it('suggests the sanitized name and derives types from mime and the extension', async () => {
    const { picker } = mockPicker()
    await saveStream(source([]).stream, 'my:orders.csv', { mime: 'text/csv;charset=utf-8' })
    expect(picker).toHaveBeenLastCalledWith({
      suggestedName: 'my_orders.csv',
      types: [{ accept: { 'text/csv': ['.csv'] } }],
    })
  })

  it.each([
    ['no mime', 'a.csv', undefined],
    ['no extension', 'report', 'text/plain'],
    ['an extension the picker rejects', 'a.tar_gz', 'application/gzip'],
    ['an over-long extension', 'a.abcdefghijklmnopq', 'text/plain'],
  ])('passes no types with %s', async (_, name, mime) => {
    const { picker } = mockPicker()
    await saveStream(source([]).stream, name, mime ? { mime } : {})
    expect(picker).toHaveBeenLastCalledWith({ suggestedName: name, types: [] })
  })

  it('cancels the stream and resolves "cancelled" when the picker is dismissed', async () => {
    const err = dom('AbortError')
    rejectPicker(err)
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt')).resolves.toBe('cancelled')
    expect(cancel).toHaveBeenCalledWith(err)
    expect(clicks).toEqual([])
  })

  it('still resolves when cancelling the stream fails', async () => {
    rejectPicker(dom('AbortError'))
    const stream = new ReadableStream({
      cancel() {
        throw new Error('cancel failed')
      },
    })
    await expect(saveStream(stream, 'a.txt')).resolves.toBe('cancelled')
  })

  it('rejects with signal.reason before calling the picker when already aborted', async () => {
    const { picker } = mockPicker()
    const reason = new Error('stop')
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    )
    expect(picker).not.toHaveBeenCalled()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('aborts the writable and cancels the source on abort during the write', async () => {
    const ctl = new AbortController()
    const reason = new Error('stop')
    const { state } = mockPicker({ onWrite: () => ctl.abort(reason) })
    const { stream, cancel } = source(['abc'], true)
    await expect(saveStream(stream, 'a.txt', { signal: ctl.signal })).rejects.toBe(reason)
    expect(state.aborted).toBe(reason)
    expect(state.committed).toBeUndefined()
    expect(cancel).toHaveBeenCalledWith(reason)
  })

  it('rejects with signal.reason when aborted while the picker is open', async () => {
    const ctl = new AbortController()
    const reason = new Error('stop')
    const picker = vi.fn<() => Promise<never>>(async () => {
      ctl.abort(reason)
      throw dom('AbortError')
    })
    Object.assign(window, { showSaveFilePicker: picker })
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { signal: ctl.signal })).rejects.toBe(reason)
    expect(cancel).toHaveBeenCalledWith(reason)
  })

  it('aborts the picked file when the signal fires after the picker resolved', async () => {
    const ctl = new AbortController()
    const reason = new Error('stop')
    const { handle, state } = mockPicker()
    const create = handle.createWritable.getMockImplementation()!
    handle.createWritable.mockImplementationOnce(async () => {
      ctl.abort(reason)
      return create()
    })
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { signal: ctl.signal })).rejects.toBe(reason)
    expect(state.aborted).toBe(reason)
    expect(state.committed).toBeUndefined()
    expect(cancel).toHaveBeenCalledWith(reason)
  })

  it('rejects on a write error, cancels the source and commits nothing', async () => {
    const { state } = mockPicker({ failAt: 1 })
    const { stream, cancel } = source(['a', 'b', 'c'])
    await expect(saveStream(stream, 'a.txt')).rejects.toThrow('disk full')
    expect(state.committed).toBeUndefined()
    expect(cancel).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }))
    expect(clicks).toEqual([])
  })

  it('aborts the writable when the source errors', async () => {
    const { state } = mockPicker()
    const err = new Error('source failed')
    const stream = new ReadableStream<Chunk>({
      start(ctl) {
        ctl.enqueue('a')
        ctl.error(err)
      },
    })
    await expect(saveStream(stream, 'a.txt')).rejects.toBe(err)
    expect(state.aborted).toBe(err)
    expect(state.committed).toBeUndefined()
  })

  it('rejects and cancels the source when createWritable fails', async () => {
    const { handle } = mockPicker()
    const err = dom('NotAllowedError')
    handle.createWritable.mockRejectedValueOnce(err)
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt')).rejects.toBe(err)
    expect(cancel).toHaveBeenCalledWith(err)
    expect(clicks).toEqual([])
  })

  it('rejects other picker errors without falling back', async () => {
    const err = dom('NotAllowedError')
    rejectPicker(err)
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt')).rejects.toBe(err)
    expect(cancel).toHaveBeenCalledWith(err)
    expect(clicks).toEqual([])
  })
})

async function text(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer())
}

describe('saveStream fallback', () => {
  it('collects the stream into a Blob and downloads it when the API is missing', async () => {
    const { stream } = source([new Uint8Array([0xef, 0xbb, 0xbf]), 'a,б\r\n', new Uint8Array([50])])
    await expect(
      saveStream(stream, 'my:data.csv', { mime: 'text/csv;charset=utf-8' }),
    ).resolves.toBe('downloaded')
    expect(clicks).toEqual(['my_data.csv'])
    expect(blobs).toHaveLength(1)
    expect(blobs[0]!.type).toBe('text/csv;charset=utf-8')
    expect(await text(blobs[0]!)).toEqual(
      new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('a,б\r\n'), 50]),
    )
  })

  it('downloads an empty file for an empty stream', async () => {
    await expect(saveStream(source([]).stream, 'empty.bin')).resolves.toBe('downloaded')
    expect(blobs[0]!.size).toBe(0)
    expect(blobs[0]!.type).toBe('')
  })

  it.each([
    ['SecurityError', dom('SecurityError')],
    ['TypeError', new TypeError('bad types')],
  ])('falls back when the picker throws a %s', async (_, err) => {
    const picker = rejectPicker(err)
    await expect(saveStream(source(['x']).stream, 'a.txt')).resolves.toBe('downloaded')
    expect(picker).toHaveBeenCalledTimes(1)
    expect(await text(blobs[0]!)).toEqual(enc.encode('x'))
  })

  it('cancels the stream and resolves "unsupported" with fallback: "none"', async () => {
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { fallback: 'none' })).resolves.toBe('unsupported')
    expect(cancel).toHaveBeenCalledWith(expect.any(TypeError))
    expect(clicks).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('treats a SecurityError like a missing API with fallback: "none"', async () => {
    const err = dom('SecurityError')
    rejectPicker(err)
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { fallback: 'none' })).resolves.toBe('unsupported')
    expect(cancel).toHaveBeenCalledWith(err)
  })

  it('rejects with signal.reason and downloads nothing when aborted while collecting', async () => {
    const ctl = new AbortController()
    const reason = new Error('stop')
    const { stream, cancel } = source(['a'], true)
    const run = saveStream(stream, 'a.txt', { signal: ctl.signal })
    await new Promise((r) => setTimeout(r, 0))
    ctl.abort(reason)
    await expect(run).rejects.toBe(reason)
    expect(cancel).toHaveBeenCalledWith(reason)
    expect(clicks).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('rejects with signal.reason before reading the stream when already aborted', async () => {
    const reason = new Error('stop')
    const { stream, cancel } = source(['a'])
    await expect(saveStream(stream, 'a.txt', { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    )
    expect(cancel).not.toHaveBeenCalled()
    expect(stream.locked).toBe(false)
    expect(clicks).toEqual([])
  })
})
