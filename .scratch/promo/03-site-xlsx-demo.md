# site: XLSX export demo

Spec: `docs/spec.md` §4.4. ADRs 22, 27, 28. Design log Q13.

## What to build

On `/frontstash/xlsx/` and `/frontstash/ru/xlsx/`:

- The orders table of slice 02 (import `site/src/data.ts` if 02 merged first, else create it
  here with the same content) exported with `downloadXLSX` and typed `number`, `date` and
  `datetime` columns; the HYPERLINK cell exported as text.
- A sheet-name input showing the sanitized name that will be used (31 chars, no `[]:*?/\`).
- The `{ toXLSX }` bundle size read at build time from the matching `size-limit` entry in
  `package.json` and injected by `pages.mjs` (never typed by hand), next to the size of the
  generated file.
- Text: what the export supports (data and basic types, no styles or formulas), why it is a
  separate subpath, and how to open the file.

## Acceptance criteria

- [ ] Unit test: the size value is read from `package.json` and the page fails to build if the
      entry is missing.
- [ ] `e2e-site/xlsx.spec.ts`: the download is a ZIP (`PK\x03\x04`), its sheet XML contains the
      HYPERLINK value as an inline string (no `<f>` element), dates are numeric cells with a date
      style. Axe passes.
- [ ] No changeset.

Depends on 01.
