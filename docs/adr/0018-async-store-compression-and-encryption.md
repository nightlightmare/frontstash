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

## Amendment: compression implementation (#19)

Date: 2026-12-14

- **Codec records always carry `c`**, `0` when the value was stored uncompressed (below `minSize`
  or without `CompressionStream`). A record without `c` holds the value itself, so a plain record
  whose value happens to be a `Uint8Array` is never mistaken for encoded bytes.
- **Decoding is always on.** Every async store decodes a record that has `c`, whatever its own
  `compress` option, using its `deserialize` (default typed JSON). Turning `compress` off keeps
  compressed records readable; they are rewritten in the store's current form on their next write.
- **`serialize`/`deserialize` in `createAsyncStore` work on the value, not on the envelope** (the
  envelope stays a structured clone), and are only used for codec records.
- **`CompressionStream` without `'deflate-raw'`** (Chrome 80–102) counts as missing: the value is
  stored uncompressed with the flag clear.
- **Unknown flag bits are corrupt.** Until encryption lands, a record with flag `2` reads as
  corrupt; the encryption change replaces this check.
- **Size budgets.** `{ createAsyncStore }` measured 3.03 kB (limit 2.8 kB), the full
  `frontstash/storage` 4.58 kB (4.35 kB) and the root 6.92 kB (6.75 kB). About 0.27 kB of the
  0.53 kB increase is the typed JSON serializer, which the async store did not need before and
  now needs even without `compress` because any record can be a codec record; the codec itself is
  about 0.25 kB. Reading through `Response#text()` instead of `TextDecoder` and shorter error
  messages saved ~15 B; nothing else reached the 0.23 kB needed without dropping specified
  behaviour (the binary value check, the self-describing flags, the typed default). The limits
  move to **3.1 kB**, **4.65 kB** and **7 kB**. Encryption (05) will need its own increase.
  Merged after `downloadZip` (ADR 25), which had moved the root to 7.6 kB: the root is 7.78 kB with
  both, and its limit is **7.9 kB**.

## Amendment: encryption implementation (#20)

Date: 2026-12-15

- **Built on the compression codec.** This change was made on top of the unmerged compression
  branch (#19), so its codec, flags and budgets are the starting point. The codec now builds an
  encoder and a decoder per store, so the cached key provider belongs to one store; both take the
  full key `"namespace:key"`, which is the additional data.
- **Which failure is which.** Two encryption failures are `unavailable` and retried on the next
  call: a key provider that throws or rejects, on reads and writes alike (also during `keys()`
  scans, which otherwise stay silent), and anything that stops a write from encrypting (no
  `crypto.subtle`, no `crypto`, an `encrypt` that rejects because the key does not fit). The write
  then resolves `false` and stores nothing. Everything else on read is `corrupt`: a wrong key or
  tampered data (`cause` is the `OperationError`), a record shorter than an IV, no `crypto.subtle`,
  and an encrypted record in a store without `encrypt`. Without `crypto.subtle` the key provider
  is never called, so a provider that needs WebCrypto itself is not reported as unavailable.
- **The key provider is cached as a promise**, so concurrent first calls share one call; a
  rejection clears the cache.
- **Unknown flag bits** are now those above `3`.
- **The tag length is not passed**: 128 bits is WebCrypto's default for AES-GCM.
- **Size budgets.** With compression and encryption `{ createAsyncStore }` measures **3.32 kB**
  against the issue's target of 2.8 kB, which compression alone had already moved to 3.1 kB
  (3.03 kB measured). Encryption costs about 0.3 kB: the key provider and its cache, the
  `unavailable`/`corrupt` split, IV generation and the IV ‖ ciphertext layout. Compaction (joining
  IV and ciphertext through a `Blob`, decrypting into an `ArrayBuffer` that `Response` reads
  directly, one `crypto.subtle` check) saved ~35 B; dropping the remaining bytes would mean
  dropping the fail-closed check, the soft key failures or the per-key binding, all specified.
  The limits move to **3.35 kB** for `{ createAsyncStore }`, **4.9 kB** for `frontstash/storage`
  (4.87 kB measured) and **8.1 kB** for the root (8.07 kB measured; it includes the compression
  change, which predates the ZIP writer's root increase).
