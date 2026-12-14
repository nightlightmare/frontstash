# storage: WebCrypto encryption in createAsyncStore

Part of #6. Spec: `docs/spec.md` §4.1 "Codecs"; ADR 18; design log Q39–Q44.

## What to build

`encrypt?: { key: CryptoKey | (() => CryptoKey | Promise<CryptoKey>) }` for `createAsyncStore`.

- AES-GCM: random 12-byte IV per write (`crypto.getRandomValues`), 128-bit tag, `additionalData` =
  UTF-8 of `"namespace:key"`; `d` = IV ‖ ciphertext; envelope flag `c |= 2`. Runs after
  compression (04) when both are on; `serialize` → UTF-8 when alone.
- Key provider called once on first use and cached; a rejection → `onError('unavailable')`, the
  operation fails softly, the next call retries.
- No `crypto.subtle` → fail closed: `set` resolves `false` with `onError('unavailable')`;
  encrypted records read as corrupt. Never write plaintext.
- Decrypt failure → `corrupt` with `cause` = the `OperationError`. Plain records stay readable and
  are encrypted on their next write.
- `v`, `e`, `a` stay in clear (expiry and LRU work without the key).

## Acceptance criteria

- [ ] Unit tests (Node WebCrypto): round trip, IV differs per write, wrong key → corrupt, a record
      copied to another key fails (AAD), key provider sync/async/rejecting, missing
      `crypto.subtle` fails closed, plain → encrypted on write, `purgeExpired` without a key.
- [ ] Property test: any supported value survives encrypt → decrypt; ciphertext never contains
      the serialized plaintext.
- [ ] e2e (3 browsers): a non-extractable AES-GCM key round trip in real IndexedDB.
- [ ] Coverage thresholds pass.
- [ ] `{ createAsyncStore }` with compress and encrypt ≤ **2.8 kB**.
- [ ] README: "Encryption" section with the threat model from ADR 18 **verbatim in meaning**
      (protects at rest only if the key is not stored with the data; does not protect against
      XSS, extensions, malware, key holders, same-profile keys; metadata visible), plus the
      PBKDF2 (SHA-256, 600 000 iterations, random salt) and non-extractable-key recipes.
- [ ] Changeset (`minor`).

Depends on 03. Can run in parallel with 04 (see 04).
