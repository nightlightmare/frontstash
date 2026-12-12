# 3. Download behaviour: revoke delay, MIME types, file names, server no-op

Date: 2026-12-12 · Status: accepted

## Context

`docs/spec.md` §5 says `revokeObjectURL` runs "via `setTimeout(…, 0)` after `click`, and for Safari
with a ~1 s delay". It does not define MIME types, `downloadJSON` formatting or how file names
are treated.

## Decision

- **Revoke delay:** always ~1 s after the click, in every browser. Detecting Safari needs UA
  sniffing, which is fragile and costs bytes; holding a Blob URL one extra second is harmless.
- **Anchor:** a temporary `<a download>` is appended to `document.body` (Firefox ignores clicks on
  detached links), clicked and removed synchronously.
- **File names:** `downloadFile`/`downloadJSON`/`downloadCSV` always pass the name through
  `sanitizeFilename`. `downloadURL` does too when a name is given; with no name (or `''`) the
  `download` attribute is empty and the browser picks the name.
- **MIME types:** strings → `text/plain`; `ArrayBuffer`/`Uint8Array` → no type (browsers treat it
  as `application/octet-stream`); a `Blob` keeps its own type. `opts.mime` overrides all.
  `downloadJSON` → `application/json`; `downloadCSV` → `text/csv;charset=utf-8`. Blob strings are
  always encoded as UTF-8, so the charset parameter is informational. (Dropping it from
  `text/plain` and the octet-stream default kept `frontstash/download` under its 0.6 kB budget.)
- **`downloadJSON`:** pretty-prints with `space: 2` by default, since the file is meant to be read
  by people; `space: 0` gives compact JSON. A top-level `undefined` is written as `null`.
- **Server:** when `document` is undefined, every `download*` is a no-op that logs
  `[frontstash] download skipped: no DOM` via `console.warn`, silenced when
  `NODE_ENV === 'production'`.
