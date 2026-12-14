# storage: compression in createAsyncStore

Part of #6. Spec: `docs/spec.md` §4.1 "Codecs"; ADR 18; design log Q35–Q38.

## What to build

`compress?: boolean | { minSize?: number }` for `createAsyncStore` (`true` → `minSize: 1024`).

- Codec pipeline in `src/storage/codec.ts`: `serialize` (option, default typed JSON) → UTF-8 →
  `deflate-raw` via `CompressionStream` when the UTF-8 length ≥ `minSize` → `Uint8Array` in `d`,
  envelope flag `c |= 1`. Under 05 the encrypt step follows compression (flag `2`).
- Decoding follows the record's own flags; uncompressed and plain (non-codec) records still read.
- No `CompressionStream` → write uncompressed; a compressed record without `DecompressionStream`
  → corrupt.
- A top-level `Blob`, `ArrayBuffer` or typed array with a codec on → `set` rejects with `TypeError`.

## Acceptance criteria

- [ ] Unit tests: below/above threshold, flag set only when compressed, missing streams both
      ways, mixed records in one namespace, `TypeError` for binary values, custom `serialize`.
- [ ] Property test: any value the default serializer supports survives encode → decode.
- [ ] e2e: a 1 MB compressible value is stored smaller (inspect the raw IndexedDB record).
- [ ] Coverage thresholds pass; `codec.ts` fully covered.
- [ ] `{ createAsyncStore }` stays ≤ **2.8 kB**.
- [ ] README: `compress` option row; when it helps (text/JSON ≥ 1 KB), Blobs unsupported.
- [ ] Changeset (`minor`).

Depends on 03. Can run in parallel with 05: whichever lands second rebases onto the other's
`codec.ts`; the order (compress, then encrypt) and flag bits are fixed by ADR 18.
