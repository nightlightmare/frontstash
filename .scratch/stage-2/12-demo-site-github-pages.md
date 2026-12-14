# site: GitHub Pages demo (naive CSV vs frontstash CSV, storage and download showcase)

Part of #6 (stage 4 demo page). Spec: `docs/spec.md` §10 stage 4; ADR 24; design log Q65–Q68.

## What to build

A demo site mirroring llmmend's playground setup.

- `site/vite.config.mjs`: root `site/.pages`, base `/frontstash/`, aliases
  `frontstash/(storage|csv|download|xlsx)` → `src/$1/index.ts` and `frontstash` → `src/index.ts`;
  emits `sitemap.xml`. `site/pages.mjs` writes static pages per language and page (title,
  description, `hreflang` links); `site/i18n.mjs` holds all strings (en, ru); scripts in
  `site/src/*.ts`, styles in `site/src/style.css`. `site/.pages` and `site/dist` in `.gitignore`.
- `package.json`: `site:dev` (`vite --config site/vite.config.mjs`), `site:build`; `vite` dev
  dependency. Published `files` unchanged. oxlint/oxfmt/tsc cover `site/`.
- Pages:
  - **CSV**: one orders table (Cyrillic names, decimal totals, a comma, a quote, a line break, a
    harmless `=HYPERLINK("https://example.com","click")`); buttons "Naive CSV"
    (`rows.map(r => r.join(','))`, no BOM) and "frontstash CSV" (`downloadCSV`), plus
    `downloadXLSX` once 09 is released; a locale switch for the auto delimiter; numbered
    instructions to open both files in Excel and what goes wrong in the naive one.
  - **Import**: drop a file → `parseCSV` result table with detected encoding and delimiter;
    sample windows-1251 `;` and UTF-8 `,` files to download and drop back (made-up data).
  - **Storage**: a value with a TTL countdown, "open this page in another tab" sync demo,
    corrupt-data demo (edit the raw key), async store with a Blob once 03 is released.
  - **Download**: `downloadJSON`, sanitized names; ZIP, streaming save and clipboard as those
    slices are released.
    Sections for stage 2 features that are not released when this lands are left out and tracked
    in a follow-up issue.
- Optional GoatCounter: `GOATCOUNTER` env (validated `[a-z0-9-]+`) adds the cookie-free counter
  and a one-line notice; nothing without it.
- `.github/workflows/pages.yml`: on push to `main` and `workflow_dispatch`; build job
  (`pnpm site:build` with `GOATCOUNTER: ${{ vars.GOATCOUNTER }}`, `actions/upload-pages-artifact`
  of `site/dist`) and deploy job (`actions/deploy-pages`, `pages: write`, `id-token: write`,
  environment `github-pages`); `concurrency: pages`.
- CI: `pnpm site:build` in the `check` job, so pull requests build the site.
- README: a "Try it" link to https://nightlightmare.github.io/frontstash/ near the top;
  `package.json` `homepage` stays the GitHub README.

## Acceptance criteria

- [ ] `pnpm site:build` succeeds locally and in CI on a pull request.
- [ ] Unit tests for the site's pure helpers (naive CSV builder, sample data, i18n completeness:
      every key in both languages) under `test/site/`.
- [ ] A Playwright smoke test against `vite preview`: each page loads without console errors and
      the CSV page's two buttons trigger two downloads, the naive one without a BOM.
- [ ] Lint, format and typecheck cover `site/`.
- [ ] Changeset: none (the package does not change), unless README text ships in the package.
- [ ] Needs: maintainer — set Settings → Pages → Source to "GitHub Actions" before the first
      deploy; optionally create the GoatCounter site and the `GOATCOUNTER` repository variable.

Dependencies: none (later sections depend on 03, 07, 08, 09, 10, 11 being released).
