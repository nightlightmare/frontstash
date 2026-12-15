---
'frontstash': minor
---

Storage: `encrypt: { key }` option for `createAsyncStore`. Values are encrypted with AES-GCM
through WebCrypto (after `compress` when both are on), each write with a fresh random IV and bound
to its `"namespace:key"`, so a record copied to another key does not decrypt. `key` is a
`CryptoKey` or a function returning one, called once on first use; if it rejects, the operation
reports `unavailable`, fails softly and the next call tries again. Encryption fails closed: without
`crypto.subtle` `set` resolves `false` and plaintext is never written. A wrong key or tampered data
reads as `corrupt`. Versions, expiry and LRU times stay in clear, so `purgeExpired()` and eviction
work without the key, and records written before encryption was turned on stay readable and are
encrypted on their next write. The README explains what this protects against (a copied profile,
backup or disk without the key) and what it does not (XSS, extensions, malware, anyone with the
key, a key kept in the same profile), with PBKDF2 and non-extractable key recipes.
