# Glossary

Terms used across frontstash code, docs and issues.

- **Subpath**: a separately importable entry of the package (`frontstash/csv`,
  `frontstash/download`, later `frontstash/storage`). Each has its own size budget.
- **SSR-safe**: importing a module never touches `window`, `document`, `navigator` or storage;
  globals are read lazily when a function runs. On the server, browser-only actions are no-ops.
- **No-op on the server**: a `download*` call without a DOM does nothing except a dev warning
  (silenced in production).
- **Dev warning**: `console.warn` prefixed with `[frontstash]`, skipped when
  `NODE_ENV === 'production'`.
- **Cell**: one CSV field after rendering, guarding and quoting (`escapeCsvCell` produces one).
- **Column**: a `Column<R>` describing one CSV field per row: `header`, and `key` or `value`,
  optionally `format`.
- **Injection guard**: the OWASP CSV-injection defence: a `'` prefix on text cells starting with
  `=`, `+`, `-`, `@`, tab or CR, so spreadsheets do not evaluate them as formulas. Numbers are
  never guarded.
- **BOM**: the UTF-8 byte order mark (`EF BB BF`, `﻿`) at the start of CSV output; Excel
  needs it to read the file as UTF-8.
- **Auto delimiter**: `delimiter: 'auto'`: `;` when the locale's decimal separator is a comma
  (ru, de, fr…), `,` otherwise. Mirrors what Excel expects for that locale.
- **Revoke delay**: the ~1 s wait between clicking a download link and calling
  `URL.revokeObjectURL`; revoking sooner cancels downloads in Safari.
- **StashError**: the single error type frontstash reports, with a `code`
  (`unavailable` | `quota` | `corrupt` | `migration_failed`).
