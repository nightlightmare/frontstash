import { toCSV } from '../csv/csv'
import type { CsvOptions } from '../csv/types'
import { devWarn } from '../shared/env'
import { sanitizeFilename } from './filename'

/**
 * Clicks a temporary `<a download>` for `source` (a URL, or a Blob built lazily). The anchor is
 * attached to the DOM because Firefox ignores clicks on detached links. Object URLs are revoked
 * ~1 s after the click: revoking sooner cancels the download in Safari. No-op on the server.
 * Internal: shared with `saveStream`.
 */
export function save(source: string | (() => Blob), filename?: string): void {
  // Read lazily (SSR-safe): `document` is only touched when a download is requested.
  if (typeof document === 'undefined') return devWarn('download skipped: no DOM')
  const url = typeof source === 'string' ? source : URL.createObjectURL(source())
  const a = document.createElement('a')
  a.href = url
  a.download = filename ? sanitizeFilename(filename) : ''
  document.body.append(a)
  a.click()
  a.remove()
  if (url !== source) setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Saves `data` as a file. Strings default to UTF-8 text; binary data gets no type, which
 * browsers save as `application/octet-stream`; a Blob keeps its own type unless `mime` is given.
 * The file name is passed through `sanitizeFilename`. A no-op (with a dev warning) on the server.
 */
export function downloadFile(
  data: string | Blob | ArrayBuffer | Uint8Array,
  filename: string,
  opts?: { mime?: string },
): void {
  // A Blob keeps its type unless `mime` overrides it; wrapping one in a new Blob does not copy bytes.
  save(
    () =>
      new Blob([data as BlobPart], {
        type: opts?.mime ?? (data as Blob).type ?? (typeof data === 'string' ? 'text/plain' : ''),
      }),
    filename,
  )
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
export const downloadURL: (url: string, filename?: string) => void = save
