# site: downloads demo (JSON, ZIP, large files, clipboard)

Spec: `docs/spec.md` §4.3. ADRs 3, 4, 23, 26, 28. Design log Q17.

## What to build

On `/frontstash/download/` and `/frontstash/ru/download/`:

- `downloadJSON` with a file-name input that shows the `sanitizeFilename` result live (try
  `report: Q1/2025?.json`).
- `downloadZip` of three generated files (the orders CSV, the XLSX and a JSON), with a Cyrillic
  file name inside the archive.
- `saveStream` of a generated ~50 MB CSV (`toCSVStream` over generated rows) with an abort
  button wired to an `AbortController`, and a note on which browsers show a save dialog and which
  fall back to an in-memory download.
- `copyToClipboard` of a CSV snippet, with the result announced.
- Text on revoke timing and why the three-line `createObjectURL` snippet leaks or cancels.

## Acceptance criteria

- [ ] `e2e-site/download.spec.ts`: the JSON download has the sanitized name; the ZIP opens (test
      helper `test/unzip.ts`) with three entries and the Cyrillic name; the stream download
      completes in Chromium through the fallback path and abort produces no download. Axe passes.
- [ ] No changeset.

Depends on 01.
