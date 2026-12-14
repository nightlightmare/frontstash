# 25. `{ downloadZip, toZip }` size budget: 1.55 kB

Date: 2026-12-14 · Status: accepted; amends the `{ downloadZip, toZip }` budget of §5 and the
stage-2 design (Q5–Q6)

## Context

§5 budgets the typical ZIP import `{ downloadZip, toZip }` at 1.2 kB min+gzip. That import also
pulls in `downloadFile`, `sanitizeFilename` and the dev warning (~0.58 kB on their own), which
leaves ~0.6 kB for the writer and `toZip`. The implementation that covers §4.3 measures 1.51 kB.
Measured share of each part (gzip bytes saved by removing it from the bundle): name
normalization and ` (2)` dedupe ~180 B, local/central headers ~110 B, DOS time with clamping
~115 B, CRC-32 with the lazy table ~100 B, streamed read with abort and deflate ~105 B, end record
~60 B.

Packing paired 16-bit fields (name/extra lengths, the two entry counts) into one 32-bit write
saved ~10 B; other golfing (a reduce-based DOS time, dropping the `File` branch) saved under 10 B
each. Reaching 1.2 kB would mean dropping spec behaviour: reading each entry whole through
`arrayBuffer()` (no abort while reading, a second copy of stored Blobs in memory), no DOS-time
clamping, or no name normalization (path traversal in archives).

## Decision

- The `frontstash/download { downloadZip, toZip }` `size-limit` is **1.55 kB** min+gzip.
- The full `frontstash/download` subpath is raised to **2.6 kB** and the root entry to
  **5.15 kB** (measured 2.54 kB and 5.09 kB, plus margin). Merged on top of `createAsyncStore`
  (ADR 17, root 6.75 kB) the root measures 7.52 kB, so its limit is **7.6 kB**.
- The download primitives keep their 0.6 kB budget: the ZIP code tree-shakes away from them.

## Alternatives considered

- Buffer each entry with `arrayBuffer()`: ~60 B smaller, but loses abort while reading and
  doubles memory for large stored Blobs.
- A separate `frontstash/zip` subpath: does not change the size of the typical import.
