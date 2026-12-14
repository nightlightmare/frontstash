# 18. Async store codecs: compression and encryption

Date: 2026-12-14 · Status: accepted

## Context

§10 asks for compression via `CompressionStream` (async mode) and encryption via WebCrypto
(`encrypt: { key }`), with an honest README about what encryption protects against. Both are
asynchronous, so they belong to `createAsyncStore` only. The stored format must stay readable when
either option is switched on or off later, and encryption must never fall back to plaintext.

## Decision

- **Options:** `compress?: boolean | { minSize?: number }` (`true` = `minSize: 1024` bytes);
  `encrypt?: { key: CryptoKey | (() => CryptoKey | Promise<CryptoKey>) }`.
- **Pipeline:** `serialize` (default typed JSON, ADR 10) → UTF-8 → `deflate-raw` if at least
  `minSize` bytes and `CompressionStream` exists → AES-GCM → `Uint8Array` in `d`. The envelope's
  `c` flags record what was applied (`1` compressed, `2` encrypted); `v`, `e`, `a` stay in clear so
  expiry and LRU need no key. Decoding follows each record's flags.
- A top-level `Blob`, `ArrayBuffer` or typed array under a codec rejects with a `TypeError`.
- **AES-GCM:** random 96-bit IV per write, 128-bit tag, additional data = `"namespace:key"`;
  `d` = IV ‖ ciphertext. The key provider runs once and is cached; a rejection is `unavailable`
  and retried next time.
- **Fail closed:** without `crypto.subtle` (insecure context) writes return `false` with
  `onError('unavailable')`; encrypted records read as corrupt. Plaintext is never written.
- **Wrong key or tampering** is `corrupt` (GCM cannot tell them apart); `cause` is the
  `OperationError`. Records written before encryption was enabled stay readable and are encrypted
  on their next write (or at once with a `version` bump and a pass-through `migrate`).
- **No key helpers.** The README gives a PBKDF2 (SHA-256, 600 000 iterations, random salt) recipe
  and a non-extractable generated key recipe.
- **Threat model (README):** protects data at rest against someone who copies the profile, a
  backup or the disk without the key, which requires that the key is not stored with the data. It
  does not protect against XSS, extensions, malware on a running machine, anyone with the key, or a
  key kept in the same profile; keys, sizes, versions, expiry and timing are visible.

## Alternatives considered

- Encrypting the whole envelope: TTL and LRU would need the key, and expired data could not be
  purged without it.
- Treating plaintext records as corrupt once encryption is on: loses data on adoption; integrity
  against someone who can write the disk is outside the threat model.
- A separate `decrypt_failed` error code: suggests a distinction GCM cannot make.
