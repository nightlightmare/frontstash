---
'frontstash': minor
---

Download: `toZip(files, opts?)` and `downloadZip(files, filename, opts?)`, dependency-free ZIP
archives. Entries are `{ name, data, lastModified? }` or `File`s; names are UTF-8, split into
folders on `/` and `\`, cleaned of `.`/`..` segments and sanitized, and repeated paths get ` (2)`.
Each entry is deflated through `CompressionStream` when that makes it smaller, else stored.
`opts.signal` aborts with `signal.reason` and no download; more than 65 535 entries or 4 GiB
rejects with a `RangeError`. `toZip` works in any runtime; `downloadZip` is a no-op on the server.
Exported from `frontstash/download` and the root.
