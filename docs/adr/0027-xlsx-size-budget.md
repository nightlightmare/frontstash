# 27. `{ toXLSX }` size budget: 2.75 kB

Date: 2026-12-15 · Status: accepted; amends the `{ toXLSX }` budget of §5 and the stage-2 design
(Q10)

## Context

§5 budgets the typical XLSX import `{ toXLSX }` at 2.2 kB min+gzip. That import bundles the
shared ZIP writer and the typed-column date formatter of `frontstash/csv`, which cost about
0.9 kB and 0.3 kB on their own. The implementation that covers §4.4 measures 2.71 kB. Measured
share of the XLSX code (gzip bytes saved by stubbing it out of the bundle): the six fixed parts
~0.33 kB (`styles.xml` ~160 B, `[Content_Types].xml` ~110 B, workbook and relationships ~50 B),
cell rendering with escaping, limits, dates and sheet name ~0.75 kB, the rest glue.

Compaction tried: reusing the CSV `dateCell` (its `YYYY-MM-DD[ HH:mm:ss]` output is parsed back
with `Date.parse` instead of a second wall-time helper), one `limit()` for the three Excel limits,
column letters computed per cell instead of a cached table, `Number.isSafeInteger` for bigints.
Building the parts from an object map, or sharing more of the namespace strings, did not shrink
the gzip output. Reaching 2.2 kB would mean dropping spec behaviour or Excel safety: a
`styles.xml` without the default font, fills and border records (Excel may ask to repair the
file), no `_xHHHH_` escaping, no XML 1.0 cleaning (a control character makes the file
unreadable), or no text fallback for dates outside Excel's range.

## Decision

- The `frontstash/xlsx { toXLSX }` `size-limit` is **2.75 kB** min+gzip.
- The full `frontstash/xlsx` subpath (which adds `downloadXLSX` with `downloadFile`,
  `sanitizeFilename` and the dev warning) is limited to **3.25 kB** (measured 3.2 kB).
- Every other entry is unchanged: `frontstash/xlsx` is not re-exported from the root (ADR 22),
  and the XLSX code reuses the CSV helpers without changing them.

## Alternatives considered

- A minimal `styles.xml` with only `cellXfs`: ~100 B smaller, but untested in Excel, which is the
  one reader that must open the file without a repair prompt.
- A private stored-only ZIP writer: smaller code, but ~10× larger files, rejected in ADR 22.
