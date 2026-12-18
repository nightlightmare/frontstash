# 29. `llms.txt` from the README; Context7 indexes user docs only

Date: 2026-12-18 · Status: accepted

## Context

The promotion research (§1.11, §5) asks for `llms.txt` / `llms-full.txt` "generated like
llmmend's `scripts/llms.mjs`" and a `context7.json` claiming the library on Context7. llmmend
generates both files from `docs/api.md`; frontstash keeps its whole API reference in `README.md`.
The repo also holds `docs/spec.md` (with plans for stage 3 packages that do not exist), ADRs with
rejected options, and design logs: material that misleads a coding assistant if indexed as docs.

## Decision

- `README.md` stays the single API reference. `scripts/llms.mjs` generates `llms-full.txt` (the
  README without badges and without the "More from nightlightmare" section, links absolute) and
  `llms.txt` (an llmstxt.org index: H1, summary blockquote, one H2 per subpath linking to README
  anchors on GitHub, and an `Optional` section). `node scripts/llms.mjs --check` runs in
  `pnpm check:docs` in CI and fails when either file is stale.
- Both files are committed at the repo root, listed in `package.json` `files` (they ship in the
  npm package, as in llmmend) and emitted at the site root `/frontstash/`.
- `context7.json` at the repo root excludes `docs/adr`, `docs/design`, `docs/agents`,
  `docs/spec.md`, `CLAUDE.md`, the changelog, source, tests, scripts, the site and the generated
  `llms*.txt`; it keeps the README, `GLOSSARY.md` and `examples/`. Its `rules` state the library's
  safety defaults (injection guard, BOM, soft failures, subpath imports). The claim fields `url`
  and `public_key` are added by the maintainer.
- `scripts/check-context7.mjs` runs in `pnpm check:docs` after `llms.mjs --check`: known keys
  only (the documented fields plus `url` and `public_key`), title ≤ 100, description ≤ 500,
  ≤ 50 rules of ≤ 255 characters, every `excludeFolders` entry exists.

## Amendment (2026-12-18): planned folders

`site` and `e2e-site` are created by the docs site slice, which lands separately. They are in
`excludeFolders` from the start so the site is never indexed, and the checker accepts exactly these
two as planned folders even when they do not exist yet; any other missing folder (a typo) fails.
Once the site has merged the allowance has no effect.

The rules were checked against the README and reworded where the draft was not exactly true:
`set`/`update` return `false` for a full quota or for no storage with `fallback: 'none'` (the
default fallback stores in memory and succeeds); the delimiter rule keeps the `'auto'` default and
passes a `locale` only when it differs from `navigator.language`; the IndexedDB rule cites the
README's "~5 MB of strings" instead of an unstated threshold; on the server `saveStream` resolves
`'unsupported'` and `copyToClipboard` resolves `false` rather than being plain no-ops; detected
encodings include UTF-16 and windows-1252.

## Alternatives considered

- Move the reference to `docs/api.md` as llmmend did: a large restructure that makes npm and
  GitHub readers click through, for no gain to assistants.
- Let Context7 index the whole repo: it would surface spec plans and superseded ADR options as if
  they were API.

## Consequences

Any README edit may require `node scripts/llms.mjs`; CI says so. The npm tarball grows by the two
text files (unpacked size only; `size-limit` measures `dist` and is unaffected). A future
`docs/` page meant for users must be removed from `excludeFolders` deliberately.
