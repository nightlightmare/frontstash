// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { toCSV } from '../../src/csv/csv'
import { downloadCSV, downloadFile, downloadJSON, downloadURL } from '../../src/download/download'

interface Click {
  href: string
  download: string
  connected: boolean
  revokedBefore: boolean
}

let clicks: Click[]
let blobs: Blob[]
let create: ReturnType<typeof vi.spyOn>
let revoke: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.useFakeTimers()
  clicks = []
  blobs = []
  create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return `blob:test/${blobs.length}`
  })
  revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({
      href: this.href,
      download: this.download,
      connected: this.isConnected,
      revokedBefore: revoke.mock.calls.length > 0,
    })
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const bytes = async (blob: Blob): Promise<number[]> => [...new Uint8Array(await blob.arrayBuffer())]
const anchors = () => document.querySelectorAll('a').length

describe('downloadFile', () => {
  it('clicks an attached <a download> with the object URL, then removes it', () => {
    downloadFile('hello', 'hello.txt')
    expect(clicks).toEqual([
      { href: 'blob:test/1', download: 'hello.txt', connected: true, revokedBefore: false },
    ])
    expect(anchors()).toBe(0)
  })

  it('revokes the object URL after the click, with a delay for Safari', () => {
    downloadFile('hello', 'hello.txt')
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(999)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test/1')
  })

  it('wraps strings as UTF-8 text by default', async () => {
    downloadFile('Привет', 'a.txt')
    expect(blobs[0]!.type).toBe('text/plain')
    expect(await blobs[0]!.text()).toBe('Привет')
  })

  it('keeps the type of a Blob unless a MIME type is given', async () => {
    const blob = new Blob(['x'], { type: 'application/pdf' })
    downloadFile(blob, 'a.pdf')
    expect(blobs[0]!.type).toBe('application/pdf')
    expect(await blobs[0]!.text()).toBe('x')
    downloadFile(blob, 'a.bin', { mime: 'application/x-custom' })
    expect(blobs[1]!.type).toBe('application/x-custom')
    expect(await blobs[1]!.text()).toBe('x')
  })

  it('accepts ArrayBuffer and Uint8Array as binary', async () => {
    downloadFile(new Uint8Array([1, 2, 3]), 'a.bin')
    downloadFile(new Uint8Array([4, 5]).buffer, 'b.bin', { mime: 'image/png' })
    expect(blobs[0]!.type).toBe('')
    expect(await bytes(blobs[0]!)).toEqual([1, 2, 3])
    expect(blobs[1]!.type).toBe('image/png')
    expect(await bytes(blobs[1]!)).toEqual([4, 5])
  })

  it('sanitizes the file name', () => {
    downloadFile('x', 'a/b:c.txt')
    expect(clicks[0]!.download).toBe('a_b_c.txt')
  })

  it('has the spec signature', () => {
    expectTypeOf(downloadFile).parameters.toEqualTypeOf<
      [string | Blob | ArrayBuffer | Uint8Array, string, ({ mime?: string } | undefined)?]
    >()
    expectTypeOf(downloadFile).returns.toBeVoid()
  })
})

describe('downloadJSON', () => {
  it('pretty-prints with two spaces by default', async () => {
    downloadJSON({ a: [1] }, 'state.json')
    expect(blobs[0]!.type).toBe('application/json')
    expect(await blobs[0]!.text()).toBe('{\n  "a": [\n    1\n  ]\n}')
    expect(clicks[0]!.download).toBe('state.json')
  })

  it('honours space', async () => {
    downloadJSON({ a: 1 }, 'a.json', { space: 0 })
    expect(await blobs[0]!.text()).toBe('{"a":1}')
  })

  it('writes undefined as null', async () => {
    downloadJSON(undefined, 'a.json')
    expect(await blobs[0]!.text()).toBe('null')
  })
})

describe('downloadCSV', () => {
  const rows = [{ name: 'Иван', total: 1.5 }]

  it('downloads exactly what toCSV produces, BOM included', async () => {
    downloadCSV(rows, 'orders.csv', { locale: 'ru-RU' })
    expect(blobs[0]!.type).toBe('text/csv;charset=utf-8')
    const expected = [...new TextEncoder().encode(toCSV(rows, { locale: 'ru-RU' }))]
    expect(await bytes(blobs[0]!)).toEqual(expected)
    expect(expected.slice(0, 3)).toEqual([0xef, 0xbb, 0xbf])
    expect(clicks[0]!.download).toBe('orders.csv')
  })
})

describe('downloadURL', () => {
  it('clicks a link to the URL without creating or revoking object URLs', () => {
    downloadURL('data:text/plain,hi', 'hi.txt')
    vi.runAllTimers()
    expect(clicks).toEqual([
      { href: 'data:text/plain,hi', download: 'hi.txt', connected: true, revokedBefore: false },
    ])
    expect(create).not.toHaveBeenCalled()
    expect(revoke).not.toHaveBeenCalled()
    expect(anchors()).toBe(0)
  })

  it('leaves the name to the browser when no file name is given', () => {
    downloadURL('/files/report.pdf')
    expect(clicks[0]!.download).toBe('')
  })

  it('sanitizes a given file name', () => {
    downloadURL('/x', 'CON')
    expect(clicks[0]!.download).toBe('_CON')
  })
})
