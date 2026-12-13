# 5. Package layout and size budgets

Date: 2026-12-12 · Status: accepted; storage budget amended by [ADR 13](0013-storage-size-budget-v0.3.md)

## Context

`docs/spec.md` §8 shows flat `exports` entries; the template uses nested `import`/`require`
conditions, each with `types` and `default`. §5 sets budgets (csv ≤ 1.2 kB, download ≤ 0.6 kB
min+gzip) but `downloadCSV` necessarily pulls in the CSV writer, and the README imports
`downloadCSV` from the root.

## Decision

- Keep the template's nested `exports` layout (correct types for both ESM and CJS consumers,
  verified by `attw`). Subpaths shipped in v0.1: `.`, `./csv`, `./download`.
- The root entry re-exports everything shipped (`csv`, `download`, `StashError`), so
  `import { downloadCSV } from 'frontstash'` from the README works. `sideEffects: false` keeps it
  tree-shakable.
- `downloadCSV` lives in `frontstash/download` (spec §4.3) and imports the CSV writer.
- `size-limit` measures **min+gzip** (`gzip: true`), as the spec states, not brotli.
- The 0.6 kB `download` budget applies to the download primitives without `downloadCSV`
  (`downloadFile`, `downloadJSON`, `downloadURL`, `sanitizeFilename`). The full subpath and the
  root entry get their own, looser budgets just above their measured sizes, so growth is noticed.

`docs/spec.md` §5 now states this rule next to the budgets: a module budget applies to its typical
import; the full subpath and the root entry have their own `size-limit` limits.
