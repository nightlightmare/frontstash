# site: scaffold, layout, release-gated Pages deploy and site tests

Spec: `docs/spec.md` §10 stage 4. ADRs 24 and 28. Design log `docs/design/promo.md` Q1–Q8,
Q14, Q18–Q32, Q37, Q40–Q42. Supersedes issue #27.

## What to build

The site skeleton with all five pages carrying their text and code snippets; the interactive
demos come in slices 02–06.

- `site/vite.config.mjs`: root `site/.pages`, base `/frontstash/`, aliases `frontstash` →
  `src/index.ts` and `frontstash/(storage|csv|download|xlsx)` → `src/$1/index.ts`; emits
  `sitemap.xml`. Header comment says how to run (`pnpm site:dev`) and how it deploys.
- `site/pages.mjs`: static HTML per language (`en` at the root, `ru` under `ru/`) and page
  (`''` CSV export, `xlsx/`, `import/`, `storage/`, `download/`): unique `<title>`,
  `<meta name="description">` (≤ 160 chars) and `<h1>` per Q8; `<html lang>`, `canonical`,
  `hreflang` alternates (`en`, `ru`, `x-default`), Open Graph title/description/url; the CSP meta
  tag of Q21; the `google-site-verification` meta tag on the two home pages only when
  `GOOGLE_SITE_VERIFICATION` matches `[A-Za-z0-9_-]+`. Written so a later slice can add
  Markdown-sourced pages.
- `site/i18n.mjs`: every string in `en` and `ru`, including the footer's "More from
  nightlightmare" lines (llmmend, promisepilot, russkit; Russian on Russian pages, links to
  `https://github.com/nightlightmare/<name>`) and the privacy line of Q20.
- Layout: header (name, `<nav>` with `aria-current`, language links with `hreflang`/`lang`,
  `npm i frontstash` with a copy button using `copyToClipboard`), main, footer (repo, npm,
  licence, privacy line, More from nightlightmare). `prefers-color-scheme` light/dark, system
  fonts, no external resources.
- Each page: intro text (the problem and the fix, a few paragraphs, en and ru), an empty demo
  container with a heading for the coming slice, and a "Use it in code" block whose code is
  `site/src/snippets/<page>.ts` imported with `?raw` (snippets typecheck against `src/`).
- Scripts: `site:dev`, `site:build`, `site:preview`, `test:site`; `vite` and
  `@axe-core/playwright` dev dependencies. `.gitignore`: `site/.pages/`, `site/dist/`.
  `tsconfig.json` includes `site` and `e2e-site`; `.oxlintrc.json` and `.oxfmtrc.json` ignore
  `site/dist`.
- `scripts/pages-gate.mjs`: prints `deploy=true|false` (pending changesets = any
  `.changeset/*.md` except `README.md`).
- `.github/workflows/pages.yml` per Q26: on push to `main` and `workflow_dispatch` (input `force`,
  boolean, default `false`); jobs `gate` → `build` (`if` gate or force; `pnpm site:build` with
  `GOOGLE_SITE_VERIFICATION: ${{ vars.GOOGLE_SITE_VERIFICATION }}`; `upload-pages-artifact` of
  `site/dist`) → `deploy` (`pages: write`, `id-token: write`, environment `github-pages`,
  `deploy-pages`); `concurrency: pages`; a job-summary line when skipped. Top-level
  `permissions: contents: read`.
- CI (`ci.yml`): `pnpm site:build` in `check` after `pnpm build`; `pnpm test:site` in `e2e`
  (install Chromium is already there).
- `GLOSSARY.md`: **Demo site** (the GitHub Pages site under `site/`, built from `src/`) and
  **Release gate** (the site deploys only when no changesets are pending, ADR 28).

## Acceptance criteria

- [ ] `pnpm site:build` passes locally and in CI; `site/dist` has 10 HTML pages and
      `sitemap.xml` with all 10 URLs and their alternates.
- [ ] Unit tests in `test/site/`: i18n parity (same keys in `en` and `ru`, no empty strings),
      page list ↔ sitemap, the verification-token validation, `pages-gate.mjs` on fixture
      directories (none, only README, one changeset).
- [ ] `playwright.site.config.ts` + `e2e-site/site.spec.ts` (Chromium, `vite preview`): each of
      the 10 pages loads with no console errors, makes no request to another origin, has exactly
      one `<h1>`, and passes axe with no `serious`/`critical` violations; nav and language links
      resolve to 200.
- [ ] `pnpm lint`, `pnpm format:check`, `pnpm typecheck` cover `site/` and `e2e-site/`.
- [ ] `npm pack --dry-run` lists no `site/` file; `pnpm size` unchanged.
- [ ] No changeset.
- [ ] Needs: maintainer — Settings → Pages → Build and deployment → Source: **GitHub Actions**
      before the first deploy.
- [ ] Needs: maintainer — after the first deploy, Google Search Console: add the URL-prefix
      property `https://nightlightmare.github.io/frontstash/`, method "HTML tag", save the token
      as repository variable `GOOGLE_SITE_VERIFICATION`, re-run Pages (dispatch), click Verify,
      then submit `https://nightlightmare.github.io/frontstash/sitemap.xml`.
- [ ] Needs: maintainer — close #27 as superseded by these slices.

Dependencies: none.
