---
'frontstash': minor
---

Storage: `compress` option for `createAsyncStore` (`true` or `{ minSize }`, default 1024 bytes).
Values are serialized (typed JSON by default, or your `serialize`/`deserialize`), encoded as UTF-8
and compressed with `deflate-raw` through `CompressionStream` once they reach `minSize`, which
shrinks large text and JSON several times over. Every record says how it was stored, so plain,
uncompressed and compressed records mix in one namespace and stay readable when the option is
turned on or off. Without `CompressionStream` values are stored uncompressed. A top-level `Blob`,
`ArrayBuffer` or typed array under `compress` rejects `set` with a `TypeError`.
