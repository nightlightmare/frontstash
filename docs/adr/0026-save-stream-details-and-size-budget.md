# 26. `saveStream`: implementation details and a 0.9 kB size budget

Date: 2026-12-15 · Status: accepted; refines [ADR 23](0023-download-stage-2.md) and amends the
`{ saveStream }` budget of §5 and the stage-2 design (Q10, Q63)

## Context

§4.3 and ADR 23 settle what `saveStream` does; implementing it left a few details open, and the
typical import `{ saveStream }` does not fit its 0.7 kB budget. That import also pulls in the
download helper, `sanitizeFilename` and the dev warning, which measure 540 B on their own. The
smallest implementation that covers §4.3 measures 869 B, so `saveStream` itself is ~330 B:
the picker call with `types` ~70 B, error classification (cancel / fall back / reject, with the
signal checked) ~140 B, the memory fallback and `pipeTo` ~120 B.

Compaction already applied: one `try` around the picker and `createWritable`; `pipeTo(dest,
{ signal })` does the abort/cancel bookkeeping in both paths (the memory fallback pipes into a
`WritableStream` that collects chunks); the fallback calls the internal download helper instead
of `downloadFile`; the server takes the same "missing API" path instead of an early return. Each
step saved 20–40 B; reaching 0.7 kB would mean dropping spec behaviour (signal handling,
`types`, or the distinction between `'cancelled'`, `'unsupported'` and a rejection).

## Decision

- **Budget:** the `frontstash/download { saveStream }` `size-limit` is **0.9 kB** min+gzip (869 B
  measured). The full `frontstash/download` subpath is raised to **2.95 kB** (2.87 kB measured)
  and the root entry to **7.9 kB** (7.84 kB measured). The download primitives keep 0.6 kB.
  Merged after compression, encryption and `copyToClipboard`, which had moved the subpath to
  2.95 kB and the root to 8.5 kB: with `saveStream` they measure 3.17 kB and 8.66 kB, and the
  limits are **3.25 kB** and **8.8 kB**.
- **Picker arguments:** `types` is `[{ accept: { [mime]: [ext] } }]` when both exist, else `[]`
  (the API's default). MIME parameters are dropped (`text/csv;charset=utf-8` → `text/csv`) and
  only extensions of `.` plus 1–15 ASCII letters, digits or `+` are passed, because Chromium
  rejects anything else with a `TypeError`, which would needlessly trigger the fallback.
- **Missing API:** the picker is looked up on `globalThis` and called directly, so a missing API
  surfaces as the same `TypeError` as invalid arguments and takes the same path.
- **Server:** no picker, so the stream is cancelled and the call resolves `'unsupported'` with
  the dev warning, exactly like `fallback: 'none'`. Nothing reads the stream there, and cancelling
  releases its producer (for example a `fetch` body).
- **`createWritable` errors** share the picker's handling: `AbortError` → `'cancelled'`,
  `SecurityError`/`TypeError` → fallback, anything else (`NotAllowedError`…) cancels the source
  and rejects.
- **Abort while the picker is open:** the source is cancelled with `signal.reason` and the call
  rejects with it, whatever the picker returned.
- **Strings** are written to the file writable as they are: `FileSystemWritableFileStream`
  encodes string chunks as UTF-8, and `Blob` does the same in the fallback, so no `TextEncoder`
  pass is needed. The result is byte-identical to encoding each chunk.

## Alternatives considered

- An explicit `TransformStream` with `TextEncoder`: ~40 B more for identical output.
- Leaving the stream untouched on the server: an extra branch for no benefit to the caller.
