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

## Amendment: clipboard implementation and size (2026-12-14)

- A missing `navigator.clipboard` (or `writeText`/`write`) throws synchronously inside the `try`,
  so the `execCommand` fallback still runs before the first `await`, inside the user gesture. The
  textarea is focused explicitly before `select()` (engines differ on whether `select()` focuses).
  `execCommand` throwing or returning `false` resolves `false`; in a `finally` the element is
  removed, every selection range is restored, and the previously focused element is focused last:
  in Chromium a focused input's own selection is held by the input, not by the document ranges, and
  `removeAllRanges()` after the focus collapsed it (found by the e2e test).
- The Blob is re-wrapped as `new Blob([blob], { type })` with the item's type: Chromium rejects a
  `ClipboardItem` whose Blob type differs from its key, so an untyped Blob failed as `text/plain`.
  Wrapping does not copy the bytes.
- **Budget:** `{ copyToClipboard }` measures **459 B**; the budget moves from 0.4 kB to
  **0.47 kB**. After compaction (one `try` for both data kinds, the missing API handled by the same
  `catch`) the required dev warning alone costs 54 B (`devWarn` with its `NODE_ENV` guard),
  restoring all selection ranges rather than the first ~27 B and the Chromium Blob re-typing
  ~17 B; none can go without dropping specified behaviour. The full `frontstash/download` limit
  moves from 1.7 kB to 1.95 kB (measured 1.91 kB) and the root from 6.75 kB to 7 kB (measured
  6.94 kB).
  Merged after `downloadZip` (ADR 25) and async-store compression (ADR 18): with all three, the
  full `frontstash/download` measures 2.84 kB (limit 2.6 → 2.95 kB) and the root 8.07 kB
  (limit 7.9 → 8.25 kB).

## Alternatives considered

- A service-worker streaming fallback (StreamSaver-style): needs a hosted worker; too heavy.
- Returning `boolean` from `saveStream`: cannot tell "user cancelled" from "unsupported".
