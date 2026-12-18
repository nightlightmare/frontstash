# docs: context7.json for Context7 indexing and claiming

ADR 29. Design log Q35. Research `promotion.md` §1.11, §5.

## What to build

- `context7.json` at the repo root:
  ```json
  {
    "$schema": "https://context7.com/schema/context7.json",
    "projectTitle": "frontstash",
    "description": "Typed browser storage (localStorage, sessionStorage, IndexedDB, cookies) with TTL, migrations and safe fallbacks; Excel-friendly CSV and XLSX export; CSV import from Excel and 1C; file downloads. Zero dependencies, SSR-safe.",
    "excludeFolders": [
      "docs/adr",
      "docs/design",
      "docs/agents",
      ".changeset",
      ".github",
      ".scratch",
      "site",
      "scripts",
      "test",
      "e2e",
      "e2e-site",
      "src"
    ],
    "excludeFiles": [
      "CHANGELOG.md",
      "LICENSE",
      "CLAUDE.md",
      "spec.md",
      "excel-checklist.md",
      "llms.txt",
      "llms-full.txt"
    ],
    "rules": [
      "Import from subpaths: frontstash/storage, frontstash/csv, frontstash/download. frontstash/xlsx is only available from its own subpath, not from the root.",
      "Store set() and update() return false on quota or unavailable storage instead of throwing; check the result and pass onError to see why.",
      "For CSV meant for Excel, use toCSV or downloadCSV with the defaults (BOM, injection guard on); do not build CSV with join(',').",
      "Use delimiter: 'auto' with the user's locale so Excel in ru, de or fr locales splits columns on ';'.",
      "Use createAsyncStore (IndexedDB) for Blobs, Files and values larger than a few hundred kilobytes; createStore is for small JSON-like values.",
      "encrypt in createAsyncStore protects data at rest on disk, not against XSS: any script on the page can read it.",
      "download*, saveStream and copyToClipboard are no-ops on the server; call them from event handlers in the browser.",
      "To import user files use parseCSV(await file.arrayBuffer()) so the encoding (UTF-8, windows-1251) and delimiter are detected."
    ]
  }
  ```
  Verify each rule against the README before committing; reword any that is not exactly true.
- `scripts/check-context7.mjs`: validates the file (known keys only: the documented Context7
  fields; `projectTitle` ≤ 100, `description` ≤ 500, ≤ 50 `rules` of ≤ 255 chars, every
  `excludeFolders` entry exists in the repo). `check:docs` runs it after `llms.mjs --check`
  (create the script entry if 07 has not merged).
- `.oxfmtrc.json`: nothing, unless oxfmt reformats the file (then commit the formatted file).

## Acceptance criteria

- [ ] Unit test of the checker on valid and invalid fixtures (too-long rule, unknown key,
      missing folder).
- [ ] `pnpm check:docs` passes in CI.
- [ ] `npm pack --dry-run` does not list `context7.json`.
- [ ] No changeset.
- [ ] Needs: maintainer — after merge: add `https://github.com/nightlightmare/frontstash` at
      `https://context7.com/add-library` (GitHub tab); open
      `https://context7.com/nightlightmare/frontstash`, click **Claim**, copy the JSON, and add
      `"url": "https://context7.com/nightlightmare/frontstash"` and `"public_key": "pk_…"` to
      `context7.json` on `main` (the checker must accept both keys); or claim through the Context7
      GitHub App without the two fields. Then refresh the library on its page and check that the
      rules were accepted in the library logs (one rejected rule drops all).

Dependencies: none.
