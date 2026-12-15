---
'frontstash': minor
---

Download: `copyToClipboard(data: string | Blob): Promise<boolean>`. Strings use
`navigator.clipboard.writeText`, falling back to a synchronous `execCommand('copy')` from a temporary
hidden textarea when the API is missing or rejects (focus and selection are restored). Blobs are
written as a `ClipboardItem` of their type (`text/plain` when empty). Never rejects; resolves `false`
on failure and on the server (with a dev warning). Exported from `frontstash/download` and the root.
