# download: copyToClipboard with an execCommand fallback

Part of #6. Spec: `docs/spec.md` §4.3 "Stage 2 additions"; ADR 23; design log Q64.

## What to build

`copyToClipboard(data: string | Blob): Promise<boolean>` in `src/download/clipboard.ts`, exported
from `frontstash/download` and the root.

- String: `navigator.clipboard.writeText` when present; when missing, synchronous
  `execCommand('copy')` from a temporary read-only, off-screen `<textarea>` appended to
  `document.body` (previous selection ranges and focus restored, element removed); when
  `writeText` rejects, the same fallback once.
- Blob: `navigator.clipboard.write([new ClipboardItem({ [blob.type || 'text/plain']: blob })])`;
  no fallback.
- Never rejects; `false` on failure; server → `false` + dev warning.

## Acceptance criteria

- [ ] Unit tests (happy-dom, mocked APIs): each path, selection/focus restore, element removed even
      when `execCommand` throws, Blob without type, missing `ClipboardItem`, server.
- [ ] e2e: Chromium with `clipboard-read`/`clipboard-write` permissions reads back the text; a
      page with `navigator.clipboard` removed exercises `execCommand` in all 3 browsers.
- [ ] Coverage thresholds pass.
- [ ] `size-limit` entry `frontstash/download { copyToClipboard }` ≤ **0.4 kB**.
- [ ] README: section with the portable clipboard types (`text/plain`, `text/html`, `image/png`)
      and "call from a user gesture"; npm keyword `clipboard`.
- [ ] Changeset (`minor`).

Dependencies: none.
