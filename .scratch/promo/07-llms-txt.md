# docs: generate llms.txt and llms-full.txt from the README and check them in CI

ADR 29. Design log Q33, Q34, Q36. Research `promotion.md` §1.11.

## What to build

- `scripts/llms.mjs` (no dependencies; a small fenced-code-aware heading parser inside):
  - `llms-full.txt`: `README.md` without the badge block, without the "More from nightlightmare"
    section, relative links made absolute (`https://github.com/nightlightmare/frontstash/blob/main/…`).
  - `llms.txt` (llmstxt.org): `# frontstash`; a blockquote from the README lead paragraph; a
    paragraph on install, subpaths and the soft-failure rule; `## Guides` linking every top-level
    README feature section; one H2 per `### frontstash/<subpath>` of the README "API" section
    (`frontstash/storage`, `frontstash/csv`, `frontstash/download`, `frontstash/xlsx`) listing its
    sub-headings as `[heading](https://github.com/nightlightmare/frontstash#anchor): first
    sentence`; `## Optional` with `llms-full.txt`, `CHANGELOG.md` and the demo site
    `https://nightlightmare.github.io/frontstash/`.
  - `--check`: exit 1 with "run node scripts/llms.mjs" when either file differs.
- `package.json`: `"check:docs": "node scripts/llms.mjs --check"` (slice 08 appends its check);
  `files`: `["dist", "llms.txt", "llms-full.txt"]`.
- `ci.yml` `check` job: `pnpm check:docs` after `pnpm format:check`.
- Commit the generated `llms.txt` and `llms-full.txt`; `.oxfmtrc.json` ignores them if oxfmt
  touches `.txt` (check).
- Site: `site/vite.config.mjs` emits both files at the site root (`/frontstash/llms.txt`,
  `/frontstash/llms-full.txt`); `site.spec.ts` checks both return 200 with `text/plain`.

## Acceptance criteria

- [ ] Unit test `test/llms.test.ts` on a small README fixture: anchors match GitHub's (lower
      case, punctuation dropped, spaces → hyphens, backticks removed), code fences are skipped,
      the badge block and the cross-link section are stripped, the output starts with an H1 and a
      blockquote.
- [ ] Every link in `llms.txt` points to an anchor that exists in `README.md` (asserted in the
      test).
- [ ] `pnpm check:docs` passes in CI and fails after a README heading change without
      regeneration (shown in the PR description).
- [ ] `npm pack --dry-run` lists `llms.txt` and `llms-full.txt` and nothing else new;
      `pnpm check:publish` and `pnpm size` unchanged.
- [ ] No changeset: the files ride along with the next release (they ship in the package).

Dependencies: none for the generator, files and CI; the site emission needs 01 (do it in this
slice if 01 has merged, otherwise in 01's follow-up review).
