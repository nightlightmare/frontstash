import { devWarn } from '../shared/env'
import { save } from './download'
import { sanitizeFilename } from './filename'

/** The part of the File System Access API we use (not in TypeScript's DOM lib). */
interface SaveFilePicker {
  showSaveFilePicker(opts: {
    suggestedName: string
    types: { accept: Record<string, string[]> }[]
  }): Promise<{ createWritable(): Promise<WritableStream<Uint8Array | string>> }>
}

/**
 * Saves `stream` as `filename` without holding it in memory where the browser can: Chromium's
 * `showSaveFilePicker` asks where to save and the chunks (strings as UTF-8) go straight to disk.
 * Call it directly from a click handler: the picker needs the click's user activation.
 *
 * Resolves `'saved'` (written to the picked file), `'cancelled'` (picker dismissed),
 * `'downloaded'` (no picker: collected into a Blob and downloaded) or
 * `'unsupported'` (no picker with `fallback: 'none'`, or on the server). A dismissed picker and
 * `'unsupported'` cancel the stream. A write error, a failing source or an abort cancels the
 * source, aborts the writable (no partial file) and rejects; an aborted `signal` rejects with
 * `signal.reason` before the picker opens.
 */
export async function saveStream(
  stream: ReadableStream<Uint8Array | string>,
  filename: string,
  opts: { mime?: string; signal?: AbortSignal; fallback?: 'memory' | 'none' } = {},
): Promise<'saved' | 'downloaded' | 'cancelled' | 'unsupported'> {
  const { signal } = opts
  signal?.throwIfAborted()
  const name = sanitizeFilename(filename)
  // The picker rejects MIME parameters and extensions other than `.` + up to 15 [a-z0-9+].
  const mime = opts.mime?.split(';')[0]
  const ext = /\.[a-z\d+]{1,15}$/i.exec(name)
  let parts: BlobPart[] | undefined
  let dest
  try {
    // No `await` before this call: the picker needs the click's transient user activation. A
    // missing API (other engines, the server) throws a TypeError here, like invalid arguments.
    dest = await (
      await (globalThis as unknown as SaveFilePicker).showSaveFilePicker({
        suggestedName: name,
        types: mime && ext ? [{ accept: { [mime]: [ext[0]] } }] : [],
      })
    ).createWritable()
  } catch (e) {
    const type = (e as Error).name
    // A missing API, a cross-origin iframe (`SecurityError`) or invalid `types` fall back.
    const fallback = /^(Security|Type)Error$/.test(type)
    const server = typeof document === 'undefined'
    if (!fallback || opts.fallback === 'none' || server) {
      if (server) devWarn('download skipped: no DOM')
      await stream.cancel(signal?.aborted ? signal.reason : e).catch(() => {})
      signal?.throwIfAborted()
      if (type === 'AbortError') return 'cancelled'
      if (!fallback) throw e
      return 'unsupported'
    }
    dest = new WritableStream({ write: (c) => void parts!.push(c as BlobPart) })
    parts = []
  }
  // On an abort `pipeTo` cancels the source and aborts `dest` with `signal.reason`; a failing
  // source aborts `dest` and a failing write cancels the source. The browser discards the swap
  // file of an aborted or errored writable, so no partial file is left. Strings are written as
  // UTF-8 by both the file writable and `Blob`.
  await stream.pipeTo(dest, opts)
  if (!parts) return 'saved'
  save(() => new Blob(parts!, { type: opts.mime ?? '' }), filename)
  return 'downloaded'
}
