# Stage 2 design log

Date: 2026-12-14 · Scope: `docs/spec.md` §10 stage 2 and GitHub issue #6, plus the GitHub Pages
demo site (stage 4 "naive CSV vs frontstash CSV" and a storage/download showcase).

This is the full question log of the design pass. Every recommended answer was pre-approved by
the maintainer and is adopted, except where it would break a principle of `docs/spec.md`; those
places say so. The resulting specification is in `docs/spec.md` (§4, §5, §6, §10), the
hard-to-reverse decisions in ADRs 16–24, and the implementation slices in `.scratch/stage-2/`.

Facts looked up for this pass (2026-12-14):

- Current sizes (min+gzip, `pnpm size`): storage 2.15 kB of 2.2 kB, csv 918 B of 1.2 kB,
  download primitives 592 B of 600 B, download 1.32 kB of 1.4 kB, root 3.47 kB of 3.5 kB.
- A throwaway prototype of per-key schema validation in `createStore` (reverted) measured
  **+73 B**; with the validation folded into a single exit of `read` and the duplicated code
  removed from `StashError` messages, the subpath measured **2203 B**: 3 B over the limit.
- `showSaveFilePicker`: Chrome/Edge 86+ only; Firefox (vendor position negative) and Safari
  (opposed) do not ship it, and it is not expected to become Baseline
  ([caniuse](https://caniuse.com/mdn-api_window_showsavefilepicker),
  [web-features](https://web-platform-dx.github.io/web-features-explorer/features/file-system-access)).
- `CompressionStream` with `'deflate-raw'`: Chrome 103, Firefox 113, Safari 16.4; Baseline since
  May 2023 ([caniuse](https://caniuse.com/mdn-api_compressionstream_compressionstream_deflate-raw)).
  Node 24 has it (checked locally).
- `TextDecoder('windows-1251')` and `'windows-1252'`: every browser (WHATWG Encoding Standard),
  Node 24 (full ICU) and Bun 1.4 (checked locally); `TextDecoder('utf-8', { fatal: true })`
  throws a `TypeError` on invalid bytes.
- Node 24 has `crypto.subtle`, `BroadcastChannel`, `structuredClone`, `navigator.locks` and
  `zlib.crc32`, but no `indexedDB`.
- llmmend's demo site: a `site/` folder with `vite.config.mjs` (aliases the package to `src/`),
  `pages.mjs` (static pages per language and tab), `i18n.mjs`, `site/src/*.ts`; scripts
  `site:dev`/`site:build`; `.github/workflows/pages.yml` builds on push to `main` and deploys with
  `actions/deploy-pages`; CI runs `pnpm site:build` on pull requests; an optional GoatCounter code
  comes from a repository variable.

---

## A. Cross-cutting rules

### 1. How does stage 2 ship?

- **Options:** (a) one big `0.2.0` at the end; (b) every slice is its own PR with a `minor`
  changeset, released whenever the version PR is merged.
- **Answer:** (b).
- **Why:** slices are independent; changesets already batch them into a version PR.

### 2. Are any existing APIs changed incompatibly?

- **Options:** (a) allow breaking changes since we are pre-1.0; (b) additive only.
- **Answer:** (b) additive only. In particular an untyped `Date` cell in CSV keeps rendering as
  `toISOString()` (see 52).
- **Why:** nothing in stage 2 needs a break; users of 0.1 upgrade without reading notes.

### 3. Do we add `StashError` codes?

- **Options:** (a) new codes (`invalid`, `decrypt_failed`, `crypto`); (b) keep the four codes.
- **Answer:** (b). Schema failures and failed decryption are `corrupt`; a missing WebCrypto, an
  unavailable IndexedDB or a failing key provider is `unavailable`.
- **Why:** callers already branch on `corrupt` ("treat as missing"); AES-GCM cannot tell a wrong
  key from tampered data anyway, so a separate code would promise a distinction we cannot make.
  The `cause` keeps the detail (schema issues, the `OperationError`).

### 4. What throws and what fails softly?

- **Options:** (a) everything resolves softly; (b) the existing rule: programmer errors throw
  (`TypeError`/`RangeError`), environment failures are reported and never throw.
- **Answer:** (b), extended: invalid options, an async schema in a sync store, a value that cannot
  be cloned or serialized, ZIP/XLSX limits exceeded and unknown encoding labels throw or reject;
  missing browser features, denied permissions, user cancellation and full quotas do not.
- **Why:** consistency with ADR 6.

### 5. Which functions take an `AbortSignal`?

- **Options:** (a) every async function; (b) only operations that can run long or wait for the
  user; (c) none.
- **Answer:** (b): `toZip`, `downloadZip`, `toXLSX`, `downloadXLSX`, `saveStream`, as
  `opts.signal`. Not the async store (each operation is one short transaction), not `parseCSV`
  (synchronous), not `copyToClipboard` (one call).
- **Why:** a signal on a 2 ms IndexedDB read is noise; a 2 GB save needs a cancel button.

### 6. What does an abort do?

- **Options:** (a) reject with a generic `AbortError`; (b) reject with `signal.reason` and clean up.
- **Answer:** (b). An already-aborted signal rejects before any side effect (no picker, no
  download). On abort: the source stream is cancelled with the reason, a File System Access
  writable is `abort()`ed (the browser discards its swap file, so no partial file remains), no
  download is started, object URLs are not created. Abort after the download was triggered is a
  no-op.
- **Why:** `signal.reason` is what `fetch` and streams do; leaving no half-written file is the
  point of the swap-file design.

### 7. Cleanup rules for listeners, channels, connections and timers?

- **Answer:**
  - Global listeners (`storage`, the async store's `BroadcastChannel` receiver) are created with
    the first subscription and closed with the last (as ADR 12).
  - Cross-tab posts use a short-lived `BroadcastChannel` (open, `postMessage`, `close`); messages
    queued before `close()` are still delivered.
  - IndexedDB connections are cached per database, closed on `versionchange`, and dropped from the
    cache on `close` (Safari's "connection lost").
  - Object URLs follow ADR 3 (revoked ~1 s after the click). No other timers.
- **Why:** nothing registered at import, nothing left open that blocks the back/forward cache
  longer than necessary.

### 8. SSR and runtimes

- **Answer:** every new export is import-safe (no global touched at import). On the server:
  `createAsyncStore` falls back to memory (Node has no `indexedDB`); `cookieStorage` reads a
  `Cookie` header string; `parseCSV`, typed columns, `toXLSX` and `toZip` work in Node ≥ 20, Bun
  and Deno (they only need `TextDecoder`, `Blob` and, optionally, `CompressionStream`);
  `downloadZip`, `downloadXLSX`, `saveStream` and `copyToClipboard` are no-ops with the usual dev
  warning and resolve to "did nothing" (`undefined`, `'unsupported'`, `false`).
- **Why:** spec §5 SSR safety; the pure parts widen the Node audience (spec §8).

### 9. Browser baseline

- **Options:** (a) support everything back to Safari 14; (b) Baseline 2023 with feature detection.
- **Answer:** (b). Required APIs are feature-detected; when missing, the documented fallback
  applies (no compression, `execCommand`, in-memory download, memory store). Nothing is
  polyfilled.
- **Why:** `CompressionStream` and `BroadcastChannel` in Safari 16.4/15.4 are the oldest bits we
  need; polyfills would break the zero-dependency, small-bundle promise.

### 10. Size budgets: how does the "typical import + full subpath" rule apply?

- **Answer:** existing typical-import budgets stay as they are; every new headline function gets
  its own typical-import budget; each full subpath and the root keep a `size-limit` entry set just
  above the measured size at implementation time (ADR 5). Budgets (min+gzip):

  | Entry                                                    | Budget                     |
  | -------------------------------------------------------- | -------------------------- |
  | `frontstash/storage` `{ createStore }`                   | 2.2 kB (unchanged, ADR 13) |
  | `frontstash/storage` `{ createAsyncStore }`              | 3.35 kB (ADR 18; was 2.8)  |
  | `frontstash/storage` `{ cookieStorage }`                 | 0.5 kB                     |
  | `frontstash/csv` `{ toCSV, toCSVStream, escapeCsvCell }` | 1.2 kB (unchanged)         |
  | `frontstash/csv` `{ parseCSV }`                          | 1.0 kB                     |
  | `frontstash/download` primitives                         | 0.6 kB (unchanged)         |
  | `frontstash/download` `{ downloadZip, toZip }`           | 1.55 kB (ADR 25)           |
  | `frontstash/download` `{ saveStream }`                   | 0.9 kB (ADR 26)            |
  | `frontstash/download` `{ copyToClipboard }`              | 0.47 kB (ADR 23 amendment) |
  | `frontstash/xlsx` `{ toXLSX }`                           | 2.75 kB (ADR 27)           |
  | full subpaths, root                                      | measured + small margin    |

- **Why:** the 2.2 kB `createStore` budget is a spec number (§5); the schema option must fit in it
  (see 16). New functions are tree-shakable, so they do not affect existing typical imports.

### 11. Package layout

- **Options:** (a) put everything into the existing subpaths; (b) new subpaths for each feature;
  (c) one new subpath, `frontstash/xlsx`, as the spec requires, everything else in existing ones.
- **Answer:** (c). `createAsyncStore` and `cookieStorage` → `frontstash/storage`; `parseCSV` →
  `frontstash/csv`; `toZip`, `downloadZip`, `saveStream`, `copyToClipboard` →
  `frontstash/download`; `toXLSX`, `downloadXLSX` → `frontstash/xlsx`. The ZIP writer is internal
  (`src/shared/zip.ts`), shared by `download` and `xlsx` through a tsdown chunk.
- **Why:** spec §10 names the modules; tree-shaking keeps the rest lean.

### 12. Does the root entry re-export the new functions?

- **Options:** (a) everything, as ADR 5; (b) everything except `frontstash/xlsx`.
- **Answer:** (b).
- **Why:** spec §10 ships XLSX "as a separate subpath `frontstash/xlsx` so the rest does not
  bloat"; CJS consumers of the root do not tree-shake. Recommending (a) would break that rule.

### 13. Test strategy

- **Answer:** Vitest + happy-dom unit tests per function; property tests with `fast-check` where a
  round trip exists (parse ↔ write, ZIP, XLSX, encode ↔ decode); `fake-indexeddb` (dev dependency)
  for the async store in Node; Playwright e2e in Chromium, Firefox and WebKit for real IndexedDB,
  cross-tab sync, clipboard and download fallbacks; the `excel-compat` job extended to typed dates
  and XLSX; `test/ssr.test.ts` and `scripts/smoke.mjs` extended to the new exports (incl. Bun and
  Deno).
- **Why:** the layers already exist; each slice only adds cases.

### 14. Coverage

- **Options:** (a) raise the threshold to 100%; (b) keep the enforced 90% and expect full coverage
  of new files.
- **Answer:** (b): CI enforces 90% (`vitest.config.ts`); every slice keeps it green and covers its
  new files fully except branches that only real browsers reach (those are covered by e2e).
- **Why:** browser-only branches (picker, real IndexedDB events) are not reachable in happy-dom.

---

## B. Storage: Standard Schema validation

### 15. What is the option called and what shape does it have?

- **Options:** (a) `schema: StandardSchema` for the whole store object; (b) `schema: { [key]: StandardSchema }`
  per key; (c) a `validate(key, value)` callback.
- **Answer:** (b), as in spec §10: `schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }`.
  Keys without a schema are not checked.
- **Why:** a store is a set of independent keys; one whole-object schema would need every key at
  once. Standard Schema covers Zod, Valibot, ArkType and others with one interface.

### 16. Does it fit the 2.2 kB `createStore` budget?

- **Options:** (a) raise the budget to 2.3 kB; (b) pay for it with savings inside the subpath;
  (c) move validation to a separate wrapper/subpath.
- **Answer:** (b). The prototype measured 2203 B: validation folded into a single exit of `read`
  (after expiry and migration) plus dropping the repeated code from error messages
  (`StashError` keeps `code`; the message becomes just the key/storage). The remaining 3 B and a
  margin must come from further savings in `store.ts`; raising the limit is not allowed.
- **Why:** (a) breaks the spec §5 budget and ADR 13 ("features that would push storage further
  must come with savings or a split"); (c) would make the spec's `schema` option a wrapper and
  could not validate migrated records.

### 17. Do we depend on `@standard-schema/spec`?

- **Options:** (a) a dependency; (b) a dev/type-only dependency; (c) vendor the interface.
- **Answer:** (c): copy `StandardSchemaV1` (version 1) into `src/storage/standard-schema.ts` and
  export the type, as the Standard Schema project recommends.
- **Why:** zero dependencies, also for types.

### 18. Can `S` be inferred from the schema?

- **Answer:** yes. With no explicit type argument, `createStore({ namespace, schema: { theme: z.enum(['light', 'dark']) } })`
  infers `S` from the homomorphic mapped type of `schema` (`StandardSchemaV1.InferOutput`). An
  explicit `S` still works; the schema must then match it.
- **Why:** one source of truth for types and validation; TypeScript infers through homomorphic
  mapped types.

### 19. When is data validated?

- **Options:** (a) on read only; (b) on read and write; (c) configurable.
- **Answer:** (a): on every read path (`get`, `has`, `update`'s `prev`, `keys`, subscription
  values), after expiry and migration.
- **Why:** stored data is the untrusted side (other app versions, devtools edits, other tabs);
  writes are already typed by TypeScript. Write validation would double the cost and the bytes.

### 20. What happens on a validation failure?

- **Answer:** the entry is a corrupt entry: `onError(StashError('corrupt'))` with
  `cause: issues`, it reads as missing, and it is left in place until overwritten or cleared
  (ADR 6). `keys()` skips it silently, like other corrupt entries.
- **Why:** spec §10: "invalid data counts as corrupted".

### 21. Is the validated output returned, and written back?

- **Answer:** the schema's output `value` is returned (so defaults and coercions apply), but it is
  not written back.
- **Why:** reads must not write (ADR 9 already limits LRU refreshes for that reason).

### 22. What if `validate` returns a Promise in `createStore`?

- **Options:** (a) treat as corrupt; (b) throw a `TypeError`; (c) skip validation.
- **Answer:** (b): `TypeError('[frontstash] async schema: use createAsyncStore')`.
- **Why:** it is a programmer error, and the Standard Schema spec asks consumers that cannot await
  to fail loudly. `createAsyncStore` awaits async schemas.

### 23. What if `validate` itself throws?

- **Answer:** it propagates (not caught).
- **Why:** Standard Schema validators report problems through `issues`, never by throwing; a throw
  is a library bug, and catching it costs bytes we do not have.

### 24. Migrated records

- **Answer:** the migration patch is written as today, then the record is validated like any
  other; a failing migrated record is reported as corrupt.
- **Why:** migrations are the most likely source of bad shapes; validating after them catches it.

---

## C. Storage: `createAsyncStore` (IndexedDB)

### 25. Name, module and shape

- **Answer:** `createAsyncStore<S>(opts: AsyncStoreOptions<S>): AsyncStore<S>` in
  `frontstash/storage`. Every `Store` method returns a Promise of the same result; `subscribe`
  stays synchronous (returns `unsubscribe`); `backend` is a
  `Promise<'indexeddb' | 'memory'>`, since the database is opened lazily and a getter must not
  block.
- **Why:** spec §10: "the same API, but asynchronous".

### 26. Which options carry over?

- **Answer:** `namespace`, `fallback`, `version`, `migrate`, `schema` (sync or async validators),
  `onQuotaExceeded`, `onError` as in `createStore`. New: `backend?: 'indexeddb' | 'memory'`
  (default `'indexeddb'`), `database?: string` (default `'frontstash'`), `compress`, `encrypt`.
  `serialize`/`deserialize` are only used when `compress` or `encrypt` is on (see 35). No custom
  `StorageLike` backends.
- **Why:** IndexedDB stores structured clones, so a serializer is not needed by default; custom
  async backends are a future question, not a stage 2 need.

### 27. Database layout

- **Options:** (a) one database per namespace; (b) one object store per namespace; (c) one
  database (`frontstash`) with one object store (`kv`) keyed by `"namespace:key"`.
- **Answer:** (c), database version `1`, out-of-line string keys. Namespace scans use
  `IDBKeyRange.bound(prefix, prefix + '￿')`.
- **Why:** adding an object store needs a database version upgrade, which blocks on other open
  tabs; one fixed schema never needs an upgrade. Same key format as Web Storage.

### 28. Record format

- **Answer:** the envelope `{ v, e?, a?, d }` stored as a structured clone; `d` is the value
  itself. With `compress`/`encrypt`, `d` is a `Uint8Array` and the envelope gets `c` (flags:
  `1` compressed, `2` encrypted).
- **Why:** structured clone keeps `Date`, `Map`, `Set`, `BigInt`, `Blob`, `File`, `ArrayBuffer`
  and typed arrays natively, which is why people reach for IndexedDB. `v`, `e`, `a` stay readable
  so expiry and LRU work without decrypting.

### 29. Values that cannot be cloned

- **Answer:** `set` rejects with the `DataCloneError` (programmer error, ADR 6). `undefined`
  removes the key, as in `createStore`.

### 30. Is `update` atomic?

- **Options:** (a) read-modify-write without guarantees; (b) one IndexedDB transaction;
  (c) the Web Locks API per key, with an in-tab queue when it is missing.
- **Answer:** (c): `navigator.locks.request('frontstash:<database>:<ns:key>', …)` around the read
  and write; without `navigator.locks`, a per-key promise chain in this tab. `fn` is synchronous.
- **Why:** an IndexedDB transaction auto-commits across `await` (decryption, decompression,
  async schemas), so (b) is impossible with codecs; Web Locks are Baseline (Chrome 69,
  Firefox 96, Safari 15.4) and cross-tab.

### 31. Quota

- **Answer:** same policies as `createStore`. A `QuotaExceededError` from a transaction triggers
  the same evict-expired → (evict-lru) → `onError('quota')`/`false` sequence; `'throw'` rejects.
  `navigator.storage.persist()` is not called; the README shows how.

### 32. Availability and fallback

- **Answer:** the database is opened on first use. No `indexedDB`, an `open` error, a
  `SecurityError` or a blocked open (other tab holds an older version, more than 3 s) reports
  `onError('unavailable')` and falls back to an in-memory map holding `structuredClone`d
  envelopes (`fallback: 'memory'`, default), or fails every write (`'none'`).
- **Why:** matches ADR 7; the memory map clones so values behave like IndexedDB ones.

### 33. Connection lifecycle

- **Answer:** one connection per database name, cached at module level and shared by stores.
  `onversionchange` closes it; a `close` event (Safari's lost connection) drops it from the
  cache; an operation that fails with `InvalidStateError` reopens once and retries. No public
  `close()`.
- **Why:** Safari still drops IndexedDB connections in background tabs; retrying once is cheaper
  than asking users to manage connections.

### 34. Cross-tab `subscribe`

- **Answer:** the local bus works as in ADR 12 (keyed by the database name). Other tabs are told
  through `BroadcastChannel('frontstash:<database>')` messages carrying the full key (`null` is
  not used: `clear()` posts each key). The receiving channel exists only while there are
  subscriptions; posts use a short-lived channel. Memory stores do not sync. Expiry and
  migrations do not notify.
- **Why:** IndexedDB has no change event; `BroadcastChannel` is Baseline (Safari 15.4).

---

## D. Storage: compression

### 35. Option shape and pipeline

- **Answer:** `compress?: boolean | { minSize?: number }` (default off; `true` means
  `minSize: 1024`). With `compress` or `encrypt`, `d` is encoded as: `serialize` (default typed
  JSON, ADR 10) → UTF-8 → `deflate-raw` when at least `minSize` bytes → encrypt → `Uint8Array`.
- **Why:** compression only pays off for larger values; serializing first makes the bytes
  deterministic. `deflate-raw` is the smallest format and the one ZIP uses too.

### 36. Values with Blobs under a codec

- **Answer:** a top-level `Blob`, `ArrayBuffer` or typed array with `compress`/`encrypt` rejects
  with a `TypeError`; nested ones are not supported (documented).
- **Why:** JSON would silently turn a Blob into `{}`; a top-level check catches the common case
  in a few bytes.

### 37. No `CompressionStream`

- **Answer:** values are written uncompressed (flag clear); a compressed record read where
  `DecompressionStream` is missing is corrupt.
- **Why:** the flag makes every record self-describing.

### 38. Compression in `createStore`?

- **Answer:** no. `CompressionStream` is asynchronous; the sync store stays sync.

---

## E. Storage: encryption

### 39. Option shape and algorithm

- **Answer:** `encrypt?: { key: CryptoKey | (() => CryptoKey | Promise<CryptoKey>) }`. AES-GCM,
  a random 96-bit IV per write, 128-bit tag, additional data = the full key `"namespace:key"`.
  Stored `d` = IV ‖ ciphertext. The key provider is called once on first use and cached; a
  rejection is reported as `unavailable` and retried on the next call.
- **Why:** AES-GCM is the WebCrypto authenticated cipher; binding the key name stops swapping
  ciphertexts between keys.

### 40. No WebCrypto (insecure context)

- **Answer:** fail closed: writes return `false` with `onError('unavailable')`, reads of
  encrypted records are corrupt. Never write plaintext.

### 41. Plaintext records in an encrypting store

- **Options:** (a) corrupt; (b) readable, re-encrypted on the next write.
- **Answer:** (b). Decoding follows each record's own flags. To encrypt existing data at once,
  bump `version` with a pass-through `migrate`.
- **Why:** turning encryption on must not lose data; the threat model is reading the disk, not
  writing it (42).

### 42. Threat model (README text)

- **Answer:** protects values at rest against someone who copies the browser profile, a backup or
  the disk **and does not have the key**, which holds only when the key is not stored next to the
  data (derived from a passphrase, or fetched from your server after login). Does **not** protect
  against XSS or a malicious extension (they run with your key), malware on a running machine,
  anyone who has the key, or a key kept in the same profile (a non-extractable `CryptoKey` in
  IndexedDB cannot be exported by scripts, but its material is in the profile). Keys, sizes,
  versions, expiry times and write timing are not hidden.
- **Why:** spec §10 demands honesty about XSS.

### 43. Key helpers

- **Answer:** none in the API; the README has two recipes: a passphrase key via PBKDF2-SHA-256
  with 600 000 iterations and a random salt (OWASP), and a non-extractable generated key kept in
  IndexedDB (with the limits of 42).
- **Why:** key management is the application's decision; a helper would suggest a safety the
  library cannot give.

### 44. Wrong key or tampered data

- **Answer:** `corrupt`, `cause` = the `OperationError`. See 3.

---

## F. Storage: cookie adapter

### 45. Shape

- **Answer:** `cookieStorage(opts?): StorageLike`, used as `createStore({ namespace, backend: cookieStorage() })`.
  Options: `cookie?: string` (a `Cookie` header; makes the storage a read-only snapshot, for the
  server), `maxAge?: number` (seconds, default 34 560 000 = 400 days, the Chrome cap),
  `path` (`'/'`), `domain`, `sameSite` (`'lax'`), `secure` (default: `location.protocol === 'https:'`).
  Cookie names and values are `encodeURIComponent`ed (`:` is not a token character).
  A write that the browser drops (over ~4 KB) is detected by reading back and thrown as a
  `QuotaExceededError` so the store's quota policy applies. Writes on a snapshot throw, so the
  store reports `unavailable` and `set` returns `false`; `removeItem` on a snapshot is a no-op
  (amended in ADR 19: the store removes expired entries while reading). Cookies have no change events: only the
  local bus notifies. `store.backend` is `'custom'`.
- **Why:** the same store and envelope on both sides is the whole feature: the browser writes, the
  server reads the same typed value during SSR. Writing `Set-Cookie` on the server is framework
  territory (out of scope).

---

## G. CSV: `parseCSV`

### 46. Signature and result

- **Answer:** `parseCSV(input: string | ArrayBuffer | ArrayBufferView, opts?): ParseResult` with
  `{ rows, headers, delimiter, encoding }`. With `header: true` (default) `rows` are
  `Record<string, string>[]` and `headers` the first line; with `header: false` `rows` are
  `string[][]` and `headers` is `undefined`. `encoding` is the label used, `null` for strings.
  Synchronous; for a `File`, pass `await file.arrayBuffer()`.
- **Why:** mirrors `toCSV` (header on by default); returning what was detected lets an import UI
  show it and offer an override.

### 47. Delimiter detection

- **Answer:** `delimiter?: ',' | ';' | '\t' | '|' | 'auto'` (default `'auto'`). Auto: for each
  candidate, count occurrences outside quotes per record in the first 10 records (at most 64 KiB);
  pick the candidate whose count is non-zero and equal on the most records, ties broken by the
  higher count, then by the order `;`, `,`, `\t`, `|`. No candidate → `','`.
- **Why:** consistency beats frequency (a decimal comma is frequent but not consistent).

### 48. Encoding detection

- **Answer:** `encoding?: 'auto' | string` (any `TextDecoder` label). Auto, for bytes: a BOM
  decides (UTF-8, UTF-16LE/BE); else strict UTF-8 (`fatal: true`); if invalid, `windows-1251`
  when bytes `0xC0–0xFF` make up at least 30% of letters (`A–Z`, `a–z`, `0xC0–0xFF`), otherwise
  `windows-1252`. The BOM is stripped from strings too.
- **Why:** strict UTF-8 almost never accepts legacy text; Cyrillic in windows-1251 is nearly all
  high bytes, Western text in windows-1252 is mostly ASCII. Locale-free, deterministic, testable.
  KOI8-R and others need an explicit label.

### 49. Parsing rules

- **Answer:** RFC 4180 quoting; record breaks `\r\n`, `\n` or a lone `\r`; lenient like Excel
  (a quote inside an unquoted field is literal, an unterminated quote runs to the end, text after
  a closing quote is appended); empty lines are skipped; no trimming; cells are strings (no type
  conversion; the injection-guard `'` is not removed). Objects: missing cells are `''`, extra
  cells are ignored, a duplicate header's last column wins. Never throws on content; a non-string,
  non-binary input is a `TypeError`.
- **Why:** imports come from 1C and old Excel; refusing a slightly broken file helps nobody.
  Removing `'` would corrupt real values that start with it.

### 50. Streaming parse?

- **Answer:** out of scope for stage 2.
- **Why:** the 1C/Excel import case is files of a few MB.

---

## H. CSV: typed columns

### 51. Shape

- **Answer:** `Column.type?: 'number' | 'date' | 'datetime'`; `CsvOptions.dateFormat?: 'iso' | 'locale'`
  (default `'iso'`); `CsvOptions.timeZone?: string` (IANA name, default the runtime's zone).
  `format` still wins over `type`.
- `'number'`: numbers and bigints as today; numeric strings (`Number(s)` finite, non-empty) become
  numbers, so `"-5"` is not guarded and `"12.5"` gets the locale's decimal separator; anything else
  is written as text.
- `'date'`/`'datetime'`: a `Date`, epoch milliseconds or a parsable string; `'iso'` writes
  `YYYY-MM-DD` / `YYYY-MM-DD HH:mm:ss`, `'locale'` writes `Intl.DateTimeFormat(locale)` short
  date (and `HH:mm:ss`); invalid → empty cell.
- **Why:** Excel and LibreOffice do not recognise `toISOString()` (`T`, `Z`) as a date, but do
  recognise `YYYY-MM-DD HH:mm:ss` in every locale; `'locale'` matches what users type.

### 52. Untyped `Date` cells

- **Answer:** unchanged (`toISOString()`).
- **Why:** additive-only rule (2); ISO with `Z` is lossless for machines.

### 53. Leading zeros (`007`)

- **Answer:** not solved in CSV (it would need a `="007"` formula, which the injection guard
  exists to prevent); the README points to `frontstash/xlsx`.

---

## I. `frontstash/xlsx`

### 54. Functions

- **Answer:** `toXLSX(rows, opts?): Promise<Blob>` and `downloadXLSX(rows, filename, opts?): Promise<void>`.
  `rows`: `Iterable` or `AsyncIterable`. Options: `columns` (the same `Column<R>`, including
  `type`), `header` (`true`), `sheetName` (`'Sheet1'`; `[]:*?/\` replaced, ≤ 31 characters),
  `timeZone`, `compress` (`true`), `signal`. MIME
  `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
- **Why:** async because deflate is a stream; a `Blob` composes without copying and works in Node.

### 55. Parts and cell types

- **Answer:** `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`,
  `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`. Strings are inline
  (`t="inlineStr"`), numbers plain, booleans `t="b"`, dates serial numbers (1900 system) styled
  with built-in formats 14 (date) and 22 (date-time), which Excel displays in the user's locale.
  `null`/`undefined`, `NaN`, `±Infinity` → no cell; unsafe bigints → strings; objects → JSON text.
  Untyped `Date` values are datetime cells. One sheet, no other styles.
- **Why:** "data and basic cell types only" (spec §10); inline strings avoid a shared-strings
  pass; built-in formats need no format strings.

### 56. Injection guard in XLSX?

- **Answer:** none needed and none applied: inline strings are never formulas.

### 57. XML edge cases and limits

- **Answer:** escape `&`, `<`, `>`, `"`; drop characters XML 1.0 forbids; escape literal
  `_xHHHH_` as `_x005F_xHHHH_`; preserve leading/trailing spaces with `xml:space="preserve"`.
  More than 1 048 576 rows, 16 384 columns or a cell over 32 767 characters → `RangeError`.
- **Why:** these are Excel's limits; silently truncating data is worse than failing.

### 58. ZIP writer

- **Answer:** internal `src/shared/zip.ts`: local headers + central directory, UTF-8 names
  (flag bit 11), CRC-32 with a lazily built table, `deflate-raw` via `CompressionStream` when
  present and smaller, otherwise stored; no ZIP64 (more than 65 535 entries or 4 GiB →
  `RangeError`). Shared with `toZip`.

---

## J. Download: ZIP

### 59. Functions and entries

- **Answer:** `toZip(files, opts?): Promise<Blob>` and `downloadZip(files, filename, opts?): Promise<void>`
  in `frontstash/download`; `files: Iterable<ZipEntry | File>`, `ZipEntry = { name, data: string | Blob | ArrayBuffer | ArrayBufferView, lastModified?: Date | number }`.
  Options: `compress` (`true`), `signal`. Strings are UTF-8.
- **Why:** `File` objects from an `<input>` zip as they are.

### 60. Entry names

- **Answer:** split on `/` and `\`, drop empty, `.` and `..` segments, pass each segment through
  `sanitizeFilename`; a repeated name gets ` (2)`, ` (3)` before the extension. Folders come only
  from paths; empty folders are not supported.
- **Why:** never produce a zip-slip path; duplicates overwrite each other when extracted.

### 61. Timestamps

- **Answer:** `lastModified`, else `File.lastModified`, else now; MS-DOS local time, clamped to
  1980–2107.

---

## K. Download: streaming save

### 62. Function

- **Answer:** `saveStream(stream: ReadableStream<Uint8Array | string>, filename, opts?): Promise<'saved' | 'downloaded' | 'cancelled' | 'unsupported'>`.
  Options: `mime`, `signal`, `fallback?: 'memory' | 'none'` (default `'memory'`). Strings are
  UTF-8 encoded per chunk, so `saveStream(toCSVStream(rows), 'orders.csv')` works.
- **Why:** an explicit result tells apart a user who cancelled from a browser without the API.

### 63. Picker and fallback

- **Answer:** `showSaveFilePicker({ suggestedName: sanitizeFilename(filename), types })` is
  called first, before any `await`, to use the click's transient activation; `types` come from
  `mime` and the extension. The stream is piped into `createWritable()`. A missing API, a
  `SecurityError` (cross-origin iframe) or a `TypeError` falls back: `'memory'` collects the
  stream into a Blob and calls `downloadFile` (`'downloaded'`); `'none'` cancels the stream and
  resolves `'unsupported'`. The user dismissing the picker (`AbortError`) cancels the stream and
  resolves `'cancelled'`. A write error aborts the writable and rejects. Details settled during
  implementation (MIME parameters, `types: []`, the server path) are in ADR 26.
- **Why:** Chromium is the only engine with the picker (facts above); Firefox and Safari need a
  fallback, and `'none'` lets apps refuse to buffer gigabytes.

---

## L. Download: clipboard

### 64. Function

- **Answer:** `copyToClipboard(data: string | Blob): Promise<boolean>` in `frontstash/download`.
  Strings: `navigator.clipboard.writeText` when present; when missing (insecure context, old
  browsers) a synchronous `execCommand('copy')` with a temporary read-only off-screen `<textarea>`
  (the selection and focus are restored); when `writeText` rejects, the `execCommand` fallback is
  tried once. Blobs: `navigator.clipboard.write([new ClipboardItem({ [type]: blob })])` with
  `type` defaulting to `text/plain`; no fallback. Never rejects; `false` on failure; a no-op with
  a dev warning on the server.
- **Why:** checking the API synchronously keeps `execCommand` inside the user gesture; only
  `text/plain`, `text/html` and `image/png` are portable clipboard types (documented).

---

## M. Demo site (GitHub Pages)

### 65. Structure

- **Answer:** mirror llmmend: `site/vite.config.mjs` (root `site/.pages`, base `/frontstash/`,
  aliases `frontstash/*` to `src/*/index.ts`), `site/pages.mjs` (static pages per language and
  page, sitemap), `site/i18n.mjs`, `site/src/*.ts`, `site/src/style.css`. Scripts `site:dev`,
  `site:build`; Vite as a dev dependency; `site/.pages` and `site/dist` ignored.
- **Why:** one pattern across the maintainer's packages; the site always shows the current code.

### 66. Pages

- **Answer:** four pages: **CSV** (the same orders table downloaded "naively" with
  `rows.map(r => r.join(','))` and with `downloadCSV`, plus `downloadXLSX`; the data has Cyrillic,
  decimal numbers, a comma, a quote, a line break and a harmless `=HYPERLINK("https://example.com","click")`;
  step-by-step "open both in Excel" instructions), **Import** (`parseCSV` on a dropped file,
  showing the detected encoding/delimiter, with sample windows-1251 and `;` files), **Storage**
  (TTL countdown, tab sync across two tabs, async store with a Blob), **Download** (ZIP,
  streaming save, clipboard). Sections for features not yet released are added by a follow-up.
- **Why:** spec §10 stage 4: "a visible difference beats any text".

### 67. Languages and analytics

- **Answer:** English and Russian; an optional GoatCounter counter from the `GOATCOUNTER`
  repository variable, as in llmmend.
- **Why:** the Russian-speaking audience is a stated target (Habr article, 1C imports).

### 68. Deployment and CI

- **Answer:** `.github/workflows/pages.yml` builds and deploys on push to `main` (and manual
  dispatch) to https://nightlightmare.github.io/frontstash/; the CI `check` job runs
  `pnpm site:build` on pull requests. Needs the maintainer to set Pages' source to GitHub Actions.

---

## N. Docs

### 69. What docs each slice updates

- **Answer:** README (feature section, API table, option table, size table), `GLOSSARY.md`
  (new terms), `docs/spec.md` stays the reference (already updated by this pass), a `minor`
  changeset, and npm `keywords` (`indexeddb`, `csv-parser`, `xlsx`, `zip`, `clipboard`) when the
  feature lands. `docs/excel-checklist.md` gains typed dates and XLSX.
