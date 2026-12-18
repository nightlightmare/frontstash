# 24. Demo site on GitHub Pages

Date: 2026-12-14 · Status: accepted; deploy trigger and analytics amended by [ADR 28](0028-site-release-gate-and-privacy.md)

## Context

§10 stage 4 asks for a demo page with "download CSV naively" and "download via frontstash" buttons.
The maintainer's llmmend package already runs a playground on GitHub Pages: a `site/` Vite app
that imports the package source, static pages per language, a `pages.yml` deploy workflow, and a
`site:build` step in CI on pull requests.

## Decision

- Mirror llmmend: `site/vite.config.mjs` (base `/frontstash/`, `frontstash/*` aliased to
  `src/*/index.ts`, so the site shows the current code), `site/pages.mjs` (static pages per
  language and page plus `sitemap.xml`), `site/i18n.mjs`, `site/src/*.ts`. Scripts `site:dev`,
  `site:build`. Vite is a dev dependency; the published `files` stay `dist`.
- Pages: CSV (naive vs frontstash, plus XLSX), Import (`parseCSV`), Storage, Download. English and
  Russian. Optional GoatCounter from the `GOATCOUNTER` repository variable.
- `.github/workflows/pages.yml` deploys on push to `main` and on manual dispatch to
  https://nightlightmare.github.io/frontstash/; the CI `check` job runs `pnpm site:build`.

## Consequences

The maintainer must set the repository's Pages source to "GitHub Actions" (and optionally the
`GOATCOUNTER` variable). Features released after the site get their section in a follow-up.
