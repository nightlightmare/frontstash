# download: saveStream via the File System Access API with fallback

Part of #6. Spec: `docs/spec.md` §4.3 "Stage 2 additions"; ADR 23; design log Q5–Q6, Q62–Q63.

## What to build

`saveStream(stream, filename, opts?)` in `src/download/save.ts`, exported from
`frontstash/download` and the root; resolves `'saved' | 'downloaded' | 'cancelled' | 'unsupported'`.

- Already-aborted `signal` → reject with `signal.reason` before calling the picker.
- Call `showSaveFilePicker({ suggestedName: sanitizeFilename(filename), types })` before any
  `await` (`types` from `mime` + extension when both exist).
- `AbortError` → cancel the stream, `'cancelled'`. Missing API, `SecurityError`, `TypeError` →
  fallback: `'memory'` (default) collects into a Blob (strings UTF-8 encoded) and calls
  `downloadFile` → `'downloaded'`; `'none'` cancels → `'unsupported'`.
- Picked file: pipe (strings encoded per chunk) into `createWritable()`; abort or write error →
  `writable.abort()`, cancel the source, reject.
- Server: `'unsupported'` with the dev warning.

## Acceptance criteria

- [ ] Unit tests with a mocked picker/writable: every result, string and byte chunks, abort
      before/during (writable aborted, source cancelled), write error, `types` derivation, the
      picker called synchronously (no microtask before it).
- [ ] e2e: Firefox and WebKit take the fallback; `saveStream(toCSVStream(rows))` downloads a file
      equal byte for byte to `toCSV(rows)`. Chromium: picker mocked via `addInitScript` (the
      native dialog cannot be driven).
- [ ] Coverage thresholds pass.
- [ ] `size-limit` entry `frontstash/download { saveStream }` ≤ **0.7 kB**; primitives stay
      ≤ 0.6 kB.
- [ ] README: "Large files" section: Chromium-only picker, the memory fallback and
      `fallback: 'none'`, call it directly from a click handler.
- [ ] Changeset (`minor`).

Dependencies: none.
