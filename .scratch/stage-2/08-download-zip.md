# download: toZip and downloadZip (with the shared ZIP writer)

Part of #6. Spec: `docs/spec.md` §4.3 "Stage 2 additions"; ADRs 22, 23; design log Q5–Q6, Q58–Q61.

## What to build

- Internal `src/shared/zip.ts`: local file headers + central directory + end record; UTF-8 names
  (bit 11); CRC-32 with a lazily built table; per-entry `deflate-raw` through `CompressionStream`
  when `compress`, available and smaller, else stored; DOS time clamped to 1980–2107; `RangeError`
  beyond 65 535 entries or 4 GiB; checks `signal` between entries and while reading data. Output is
  a `Blob` built from parts (no full copy of Blob inputs for stored entries).
- `toZip(files, opts?)` and `downloadZip(files, filename, opts?)` in `src/download/zip.ts`,
  exported from `frontstash/download` and the root. Name normalization and ` (2)` dedupe per spec;
  `File` inputs use `name` and `lastModified`; `downloadZip` saves `application/zip` via
  `downloadFile` (no-op + dev warning on the server).

## Acceptance criteria

- [ ] Unit tests: header bytes for a known fixture, names (`../a`, `a\\b`, `/x`, `CON`, unicode),
      duplicates, timestamps (pre-1980, File), stored vs deflated choice, missing
      `CompressionStream`, limits (mocked counts), abort before start and between entries
      (rejects with `signal.reason`, no download).
- [ ] Property test: for any entries, the archive read back by a small test-side reader (central
      directory + `zlib.inflateRawSync`) yields the same names and bytes; CRC equals `zlib.crc32`.
- [ ] CI: `unzip -t` on a generated archive in the e2e or excel-compat job.
- [ ] e2e: `downloadZip` in 3 browsers, file checked byte for byte.
- [ ] Coverage thresholds pass; `zip.ts` files fully covered.
- [ ] `size-limit` entry `frontstash/download { downloadZip, toZip }` ≤ **1.2 kB**; download
      primitives stay ≤ 0.6 kB; subpath and root at measured + margin.
- [ ] README: ZIP section and API row; npm keyword `zip`.
- [ ] Changeset (`minor`).

Dependencies: none.
