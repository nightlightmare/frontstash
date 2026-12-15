# 23. Download stage 2: `AbortSignal`, ZIP, streaming save, clipboard

Date: 2026-12-14 · Status: accepted; extends [ADR 3](0003-download-behaviour.md); `saveStream` details in
[ADR 26](0026-save-stream-details-and-size-budget.md)

## Context

§10 adds `downloadZip(files)`, streaming save through the File System Access API with a fallback,
and `copyToClipboard` with an `execCommand` fallback. `showSaveFilePicker` exists only in Chromium
(Firefox and Safari oppose it), and the picker and the clipboard need the click's user activation.

## Decision

- **Signals:** `toZip`, `downloadZip`, `toXLSX`, `downloadXLSX` and `saveStream` take
  `opts.signal`. An aborted signal rejects with `signal.reason` before any side effect; later
  aborts cancel the source stream, `abort()` the writable (no partial file), and never start a
  download.
- **ZIP:** `toZip(files, opts?)` / `downloadZip(files, filename, opts?)`, entries
  `{ name, data, lastModified? }` or `File`s. Names are split on `/` and `\`, `.`/`..`/empty
  segments dropped, each segment sanitized, duplicates suffixed ` (2)`. DOS time from
  `lastModified`, `File.lastModified` or now.
- **Streaming save:** `saveStream(stream, filename, opts?)` resolves `'saved' | 'downloaded' |
  'cancelled' | 'unsupported'`. The picker is called before any `await`. Missing API,
  `SecurityError` or `TypeError` → fallback (`'memory'` default: buffer to a Blob and download;
  `'none'`: cancel and resolve `'unsupported'`). A dismissed picker → `'cancelled'`.
- **Clipboard:** `copyToClipboard(string | Blob): Promise<boolean>`. Strings use
  `navigator.clipboard.writeText`, or a synchronous `execCommand('copy')` on a temporary textarea
  when the API is missing or rejects; Blobs use `ClipboardItem` only. Never rejects.
- On the server all four are no-ops with the dev warning; `toZip` works anywhere.

## Alternatives considered

- A service-worker streaming fallback (StreamSaver-style): needs a hosted worker; too heavy.
- Returning `boolean` from `saveStream`: cannot tell "user cancelled" from "unsupported".
