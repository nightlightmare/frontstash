import { devWarn } from '../shared/env'

/**
 * Copies `text` with `execCommand('copy')` from a temporary read-only, off-screen `<textarea>`.
 * Synchronous, so it keeps the caller's user gesture. The element is always removed, and the
 * previous focus and selection ranges are restored. `false` when the copy fails or throws.
 */
function copyText(text: string): boolean {
  const doc = document
  const active = doc.activeElement as HTMLElement | null
  const selection = doc.getSelection()
  const ranges = Array.from({ length: selection?.rangeCount ?? 0 }, (_, i) =>
    selection!.getRangeAt(i),
  )
  const ta = doc.createElement('textarea')
  ta.value = text
  ta.readOnly = true
  // Fixed at the top so focusing it never scrolls the page; off-screen so it never flashes.
  ta.style.cssText = 'position:fixed;top:0;left:-9999px'
  doc.body.append(ta)
  try {
    ta.focus()
    ta.select()
    return doc.execCommand('copy')
  } catch {
    return false
  } finally {
    ta.remove()
    selection?.removeAllRanges()
    ranges.forEach((range) => selection!.addRange(range))
    // Last: focusing a text field brings back its own selection, which the ranges cannot hold.
    active?.focus()
  }
}

/**
 * Copies a string, or a Blob as a `ClipboardItem` of its type (`text/plain` when empty). Strings
 * use `navigator.clipboard.writeText`; when it is missing (insecure context, old browsers) or
 * rejects, a synchronous `execCommand('copy')` fallback runs once. Blobs have no fallback; only
 * `text/plain`, `text/html` and `image/png` are portable. Call it from a user gesture. Resolves
 * `true` on success and `false` otherwise; never rejects. On the server: `false` with a dev warning.
 */
export async function copyToClipboard(data: string | Blob): Promise<boolean> {
  // Read lazily (SSR-safe).
  if (typeof document === 'undefined') {
    devWarn('clipboard skipped: no DOM')
    return false
  }
  const text = typeof data === 'string'
  // Chromium rejects an item whose Blob type differs from its key, so the Blob is re-wrapped with
  // the key's type (wrapping a Blob does not copy its bytes).
  const type = (data as Blob).type || 'text/plain'
  try {
    // A missing API throws here synchronously, so the fallback still runs inside the user gesture.
    await (text
      ? navigator.clipboard.writeText(data)
      : navigator.clipboard.write([new ClipboardItem({ [type]: new Blob([data], { type }) })]))
    return true
  } catch {
    return text && copyText(data)
  }
}
