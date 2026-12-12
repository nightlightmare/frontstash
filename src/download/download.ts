import { toCSV } from '../csv/csv'
import type { CsvOptions } from '../csv/types'
import { devWarn, getDocument } from '../shared/env'
import { sanitizeFilename } from './filename'

/** Object URLs outlive the click by this long; Safari cancels downloads revoked sooner. */
const REVOKE_DELAY = 1000

/** The document, or `undefined` with a dev warning on the server (downloads become no-ops). */
function browserDocument(): Document | undefined {
  const doc = getDocument()
  if (!doc) devWarn('download skipped: not running in a browser')
  return doc
}

/** Clicks a temporary `<a download>`; it must be in the DOM or Firefox ignores the click. */
function click(doc: Document, href: string, filename: string): void {
  const a = doc.createElement('a')
  a.href = href
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  doc.body.append(a)
  a.click()
  a.remove()
}

/**
 * Saves `data` as a file. Strings default to UTF-8 text, binary data to
 * `application/octet-stream`; a Blob keeps its own type unless `mime` is given.
 * The file name is passed through `sanitizeFilename`. A no-op (with a dev warning) on the server.
 */
export function downloadFile(
  data: string | Blob | ArrayBuffer | Uint8Array,
  filename: string,
  opts?: { mime?: string },
): void {
  const doc = browserDocument()
  if (!doc) return
  const blob =
    data instanceof Blob && !opts?.mime
      ? data
      : new Blob([data as BlobPart], {
          type:
            opts?.mime ??
            (typeof data === 'string' ? 'text/plain;charset=utf-8' : 'application/octet-stream'),
        })
  const url = URL.createObjectURL(blob)
  click(doc, url, sanitizeFilename(filename))
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY)
}

/** Saves `value` as JSON, pretty-printed with `space` (default 2). */
export function downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void {
  downloadFile(JSON.stringify(value, null, opts?.space ?? 2) ?? 'null', filename, {
    mime: 'application/json',
  })
}

/** Saves `toCSV(rows, opts)` as `text/csv`; the BOM is kept by default so Excel reads UTF-8. */
export function downloadCSV<R extends object>(
  rows: Iterable<R>,
  filename: string,
  opts?: CsvOptions<R>,
): void {
  downloadFile(toCSV(rows, opts), filename, { mime: 'text/csv;charset=utf-8' })
}

/**
 * Downloads a same-origin, `data:` or `blob:` URL. Without `filename` the browser picks the name.
 * Cross-origin URLs ignore the `download` attribute and navigate instead.
 */
export function downloadURL(url: string, filename?: string): void {
  const doc = browserDocument()
  if (doc) click(doc, url, filename === undefined ? '' : sanitizeFilename(filename))
}
