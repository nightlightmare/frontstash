// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { copyToClipboard } from '../../src/download/clipboard'

interface Copy {
  value: string
  readOnly: boolean
  connected: boolean
  focused: boolean
  selected: string
  style: string
}

let copies: Copy[]
let execResult: boolean | Error

/** `execCommand('copy')` as browsers run it: copies the focused textarea's selection. */
function execCommand(this: Document, command: string): boolean {
  expect(command).toBe('copy')
  const ta = document.querySelector('textarea')!
  copies.push({
    value: ta.value,
    readOnly: ta.readOnly,
    connected: ta.isConnected,
    focused: document.activeElement === ta,
    selected: ta.value.slice(ta.selectionStart, ta.selectionEnd),
    style: ta.style.cssText,
  })
  if (execResult instanceof Error) throw execResult
  return execResult
}

function stubClipboard(clipboard: Partial<Clipboard> | undefined): void {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

beforeEach(() => {
  copies = []
  execResult = true
  Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true })
})

afterEach(() => {
  delete (navigator as { clipboard?: unknown }).clipboard
  delete (document as { execCommand?: unknown }).execCommand
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const textareas = () => document.querySelectorAll('textarea').length

describe('copyToClipboard (string)', () => {
  it('is typed (string | Blob) => Promise<boolean>', () => {
    expectTypeOf(copyToClipboard).toEqualTypeOf<(data: string | Blob) => Promise<boolean>>()
  })

  it('uses navigator.clipboard.writeText when present', async () => {
    const writeText = vi.fn<Clipboard['writeText']>(async () => {})
    stubClipboard({ writeText })
    await expect(copyToClipboard('hello')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
    expect(copies).toEqual([])
  })

  it('falls back to execCommand synchronously when the API is missing', async () => {
    stubClipboard(undefined)
    const result = copyToClipboard('Привет\nworld')
    // The copy happens inside the call, so it keeps the user gesture.
    expect(copies).toHaveLength(1)
    await expect(result).resolves.toBe(true)
    expect(copies[0]).toMatchObject({
      value: 'Привет\nworld',
      readOnly: true,
      connected: true,
      focused: true,
      selected: 'Привет\nworld',
    })
    expect(copies[0]!.style).toContain('fixed')
    expect(textareas()).toBe(0)
  })

  it('falls back when navigator.clipboard has no writeText', async () => {
    stubClipboard({})
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(copies.map((c) => c.value)).toEqual(['x'])
  })

  it('tries the execCommand fallback once when writeText rejects', async () => {
    const writeText = vi.fn<Clipboard['writeText']>(() =>
      Promise.reject(new DOMException('denied', 'NotAllowedError')),
    )
    stubClipboard({ writeText })
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(copies).toHaveLength(1)
    expect(textareas()).toBe(0)
  })

  it('resolves false when writeText rejects and execCommand fails', async () => {
    stubClipboard({ writeText: () => Promise.reject(new Error('denied')) })
    execResult = false
    await expect(copyToClipboard('x')).resolves.toBe(false)
    expect(copies).toHaveLength(1)
  })

  it('resolves false when execCommand returns false', async () => {
    stubClipboard(undefined)
    execResult = false
    await expect(copyToClipboard('x')).resolves.toBe(false)
    expect(textareas()).toBe(0)
  })

  it('removes the textarea and resolves false when execCommand throws', async () => {
    stubClipboard(undefined)
    execResult = new Error('SecurityError')
    await expect(copyToClipboard('x')).resolves.toBe(false)
    expect(textareas()).toBe(0)
  })

  it('removes the textarea and resolves false when the fallback throws after writeText rejects', async () => {
    stubClipboard({ writeText: () => Promise.reject(new Error('denied')) })
    execResult = new Error('SecurityError')
    await expect(copyToClipboard('x')).resolves.toBe(false)
    expect(textareas()).toBe(0)
  })

  it('resolves false when execCommand is missing', async () => {
    stubClipboard(undefined)
    delete (document as { execCommand?: unknown }).execCommand
    await expect(copyToClipboard('x')).resolves.toBe(false)
    expect(textareas()).toBe(0)
  })

  it('restores the focused element and its selection', async () => {
    stubClipboard(undefined)
    document.body.innerHTML = '<input value="keep me">'
    const input = document.querySelector('input')!
    input.focus()
    input.setSelectionRange(1, 4)
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(copies[0]!.focused).toBe(true)
    expect(document.activeElement).toBe(input)
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4])
  })

  it('restores the document selection ranges', async () => {
    stubClipboard(undefined)
    document.body.innerHTML = '<p>first</p><p>second</p>'
    const text = document.querySelectorAll('p')[1]!.firstChild!
    const range = document.createRange()
    range.setStart(text, 1)
    range.setEnd(text, 4)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(selection.rangeCount).toBe(1)
    expect(selection.toString()).toBe('eco')
    expect(textareas()).toBe(0)
  })

  it('copies when the document has no Selection (getSelection() is null)', async () => {
    stubClipboard(undefined)
    vi.spyOn(document, 'getSelection').mockReturnValue(null)
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(copies.map((c) => c.value)).toEqual(['x'])
    expect(textareas()).toBe(0)
  })

  it('leaves no selection when there was none', async () => {
    stubClipboard(undefined)
    document.getSelection()!.removeAllRanges()
    await expect(copyToClipboard('x')).resolves.toBe(true)
    expect(document.getSelection()!.rangeCount).toBe(0)
  })
})

describe('copyToClipboard (Blob)', () => {
  it('writes a ClipboardItem of the Blob type', async () => {
    const write = vi.fn<Clipboard['write']>(async () => {})
    stubClipboard({ write })
    const blob = new Blob(['<b>hi</b>'], { type: 'text/html' })
    await expect(copyToClipboard(blob)).resolves.toBe(true)
    const [items] = write.mock.calls[0]!
    expect(items).toHaveLength(1)
    expect(items[0]!.types).toEqual(['text/html'])
    const copied = await items[0]!.getType('text/html')
    expect(copied.type).toBe('text/html')
    expect(await copied.text()).toBe(await blob.text())
    expect(copies).toEqual([])
  })

  it('uses text/plain for a Blob without a type, re-typing the Blob to match', async () => {
    const write = vi.fn<Clipboard['write']>(async () => {})
    stubClipboard({ write })
    await expect(copyToClipboard(new Blob(['hi']))).resolves.toBe(true)
    const item = write.mock.calls[0]![0][0]!
    expect(item.types).toEqual(['text/plain'])
    const blob = await item.getType('text/plain')
    expect(blob.type).toBe('text/plain')
    expect(await blob.text()).toBe('hi')
  })

  it('resolves false without a fallback when write rejects', async () => {
    stubClipboard({
      write: () => Promise.reject(new Error('denied')),
      writeText: vi.fn<Clipboard['writeText']>(),
    })
    await expect(copyToClipboard(new Blob(['hi']))).resolves.toBe(false)
    expect(copies).toEqual([])
  })

  it('resolves false when ClipboardItem is missing', async () => {
    const write = vi.fn<Clipboard['write']>(async () => {})
    stubClipboard({ write })
    vi.stubGlobal('ClipboardItem', undefined)
    await expect(copyToClipboard(new Blob(['hi']))).resolves.toBe(false)
    expect(write).not.toHaveBeenCalled()
    expect(copies).toEqual([])
  })

  it('resolves false when navigator.clipboard is missing', async () => {
    stubClipboard(undefined)
    await expect(copyToClipboard(new Blob(['hi']))).resolves.toBe(false)
    expect(copies).toEqual([])
  })
})
