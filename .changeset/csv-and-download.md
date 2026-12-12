---
'frontstash': minor
---

First release: `frontstash/csv` and `frontstash/download`.

- `frontstash/csv`: `toCSV`, `toCSVStream` (same output as `toCSV`) and `escapeCsvCell`. RFC 4180 quoting, UTF-8 BOM and `\r\n` by default, locale-aware `delimiter: 'auto'` and decimal separator, CSV-injection guard (numbers untouched), columns with `value` and `format`. Works in Node too.
- `frontstash/download`: `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL` and `sanitizeFilename`. Object URLs are revoked about a second after the click, links are attached to the DOM, file names are sanitized, and downloads are no-ops with a dev warning during SSR.
- The root entry re-exports both modules and `StashError`.
