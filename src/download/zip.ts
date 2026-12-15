import { devWarn } from '../shared/env'
import { writeZip } from '../shared/zip'
import { downloadFile } from './download'
import { sanitizeFilename } from './filename'

/** A file to put into a ZIP archive. `name` may contain `/` or `\` for folders. */
export interface ZipEntry {
  name: string
  /** Strings are written as UTF-8. */
  data: string | Blob | ArrayBuffer | ArrayBufferView
  /** Modification time; defaults to now. */
  lastModified?: Date | number
}

export interface ZipOptions {
  /** Deflate entries when `CompressionStream` is available and it makes them smaller. Default `true`. */
  compress?: boolean
  /** Aborting rejects with `signal.reason`; an aborted signal rejects before any work. */
  signal?: AbortSignal
}

/**
 * Packs `files` into a ZIP archive (`application/zip`). Names are split on `/` and `\`; empty,
 * `.` and `..` segments are dropped and each segment goes through `sanitizeFilename`, so no entry
 * escapes the extraction folder. A repeated path gets ` (2)`, ` (3)`… before the extension.
 * `File`s keep their `name` and `lastModified`. More than 65 535 entries or 4 GiB → `RangeError`.
 * Works in any runtime.
 */
export async function toZip(files: Iterable<ZipEntry | File>, opts?: ZipOptions): Promise<Blob> {
  const seen = new Set<string>()
  return writeZip(
    Array.from(files, (f) => {
      const path =
        f.name
          .split(/[/\\]/)
          .filter((s) => !/^\.?\.?$/.test(s))
          .map((s) => sanitizeFilename(s))
          .join('/') || 'download'
      let name = path
      for (let i = 1; seen.has(name);) name = path.replace(/([^/])(\.[^./]*)?$/, `$1 (${++i})$2`)
      seen.add(name)
      return {
        name,
        // A `File` has no `data`: it is the data itself.
        data: (f as ZipEntry).data ?? f,
        time: +(f.lastModified ?? Date.now()),
      }
    }),
    opts?.compress ?? true,
    opts?.signal,
  )
}

/**
 * Saves `toZip(files, opts)` as `filename` through `downloadFile`. An abort rejects with
 * `signal.reason` and no download starts. A no-op (with a dev warning) on the server.
 */
export async function downloadZip(
  files: Iterable<ZipEntry | File>,
  filename: string,
  opts?: ZipOptions,
): Promise<void> {
  if (typeof document === 'undefined') return devWarn('download skipped: no DOM')
  downloadFile(await toZip(files, opts), filename)
}
