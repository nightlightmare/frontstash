---
'frontstash': minor
---

Add `saveStream(stream, filename, opts?)` to `frontstash/download` (and the root): streams a
`ReadableStream` of strings or bytes to disk through the File System Access API picker in
Chromium, with an in-memory download fallback elsewhere (`fallback: 'none'` to opt out). Resolves
`'saved' | 'downloaded' | 'cancelled' | 'unsupported'`; supports `signal`, and an abort or write
error leaves no partial file.
