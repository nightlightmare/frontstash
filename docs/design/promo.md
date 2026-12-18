# Promotion prep design log

Date: 2026-12-18 · Scope: the repo-side preparation for promoting frontstash, from
`nightlightmare/packages-portfolio` `docs/research/promotion.md` (sections 0, 1.10–1.13, 3 and
5): the docs and demo site on GitHub Pages (building on ADR 24 and open issue #27), `llms.txt` and
`llms-full.txt`, `context7.json`, the "More from nightlightmare" README section, and the repo's
homepage and topics.

Out of scope by instruction: launch posts, articles, Habr/HN/Reddit texts and awesome-list PR
texts. The maintainer writes those by hand (Habr bans AI-written posts, awesome-typescript blocks
AI PRs, Show HN rejects generated one-offs), so no slice drafts or plans them.

This is the full question log. Every recommended answer was pre-approved by the maintainer and is
adopted, except where it would break a principle of `docs/spec.md` or an ADR; those places say so.
Hard-to-reverse decisions are in ADRs 28 and 29; the implementation slices are in
`.scratch/promo/`.

Facts looked up for this pass (2026-12-18):

- Repo state: npm `latest` is 0.2.0 (tag `v0.2.0`, 2026-12-14); `main` has five pending `minor`
  changesets (async store compression and encryption, `saveStream`, `copyToClipboard`, XLSX), so
  the README on `main` already documents features npm does not have. README line 19 says
  "v0.3 ships `frontstash/storage`, `frontstash/csv` and `frontstash/download`", which the
  research flags as a launch blocker.
- GitHub (`gh repo view`, `gh api …/pages`): no homepage, no topics, Pages not enabled (404). The
  About text is "Store it, export it, download it: typed browser storage with TTL & migrations,
  CSV that opens correctly in Excel, one-line downloads." Issue #27 ("site: GitHub Pages demo",
  `ready-for-agent`) holds the stage-2 site draft (design log `stage-2.md` Q65–Q68).
- The README is English only; there are no translated docs in this repo. The site is planned in
  English and Russian (ADR 24).
- llmmend (cloned 2026-12-18): `site/vite.config.mjs` (root `site/.pages`, aliases the package
  to `src/`, emits `sitemap.xml`, `llms.txt`, `llms-full.txt`), `site/pages.mjs` (static HTML per
  language and tab, `canonical`, `hreflang`, Open Graph), `site/i18n.mjs`; `pages.yml` deploys on
  push to `main` with `upload-pages-artifact` + `deploy-pages`; CI runs `pnpm site:build`;
  `scripts/llms.mjs` generates both files from `docs/api.md` with a `--check` mode inside
  `pnpm check:docs`; both files are in the package `files`. llmmend has no `context7.json` and an
  optional GoatCounter counter.
- llmstxt.org (spec page "v2.1"): an H1 is the only required part; then a blockquote summary,
  optional prose, and H2 sections of `[name](url): notes` link lists. The file lives at the site
  root or any path; the most specific one applies. Pages may offer Markdown twins (`page.md`,
  `index.md`). The current page does not mention `llms-full.txt` and no longer defines a special
  "Optional" section (it shows one only as an example heading): both are conventions.
- Context7 (`context7.com/docs/howto/claiming-libraries`, `/docs/library-owners`): anyone adds a
  public repo at `context7.com/add-library`; the owner claims it by committing `context7.json`
  to the repo root on the default branch with `url` (`https://context7.com/nightlightmare/frontstash`)
  and a personal `public_key` (`pk_…`) copied from the Claim modal (the Context7 GitHub App can
  also claim repos the owner can push to, with no file). Fields: `$schema`
  (`https://context7.com/schema/context7.json`), `projectTitle` (≤ 100), `description` (≤ 500,
  promotional text is rejected), `branch`, `folders`, `excludeFolders`, `excludeFiles` (file names
  only; setting it replaces the defaults, which exclude `CHANGELOG.md` and `LICENSE.md`),
  `includeExtensions`, `rules` (≤ 50 × 255 chars; one rejected rule drops all), `previousVersions`.
  Unknown fields are skipped. `.txt` files are indexed. Only English pages are indexed.
- GitHub Actions: events created with `GITHUB_TOKEN` do not start other workflows (except
  `workflow_dispatch` and `repository_dispatch`), so the release workflow's `gh release create`
  cannot trigger an `on: release` Pages workflow. Pages deploys need `pages: write` and
  `id-token: write`, environment `github-pages`; sites ≤ 1 GB, 100 GB/month soft bandwidth,
  10-minute deploy timeout.
- `nightlightmare.github.io` is one origin for all four project sites, so `localStorage`,
  IndexedDB and cookies are shared between `/llmmend/`, `/promisepilot/`, `/frontstash/` and
  `/russkit/`. A `robots.txt` under `/frontstash/` is ignored (crawlers read only the host root).
- Google Search Console: a `github.io` project site can only be a URL-prefix property
  (no DNS access for a Domain property); verification by HTML file or `<meta
  name="google-site-verification">`.

---

## A. Scope and relation to earlier decisions

### 1. Does this pass replace ADR 24 and issue #27, or build on them?

- **Options:** (a) start over; (b) build on ADR 24 and the #27 draft, amending only what the
  research changes; (c) implement #27 unchanged.
- **Answer:** (b). The stack, layout and pages of ADR 24 stay. This pass changes the deploy
  trigger (Q12), drops the analytics option (Q19), adds the shared-origin rule (Q31), the docs
  content and the AI-assistant files. ADR 24's status line points to ADR 28.
- **Why:** ADR 24 is sound; the research adds requirements, not a different design.
- **Needs: maintainer** — when filing the slices of `.scratch/promo/`, close #27 as superseded
  by them (its body predates the released stage-2 features and the deploy gate).

### 2. Is it a "docs site" or a demo site?

- **Options:** (a) demos only; (b) demos plus a full rendered copy of the README API reference;
  (c) demo pages that each carry a short guide (the problem, the fix, a code snippet, a link to the
  README reference).
- **Answer:** (c). Each page is written for one search query (Q8), explains the problem in a few
  paragraphs, shows the live demo and a "use it in code" snippet, and links to the README section.
  The API reference stays in the README.
- **Why:** one reference avoids two copies drifting; Google needs pages that answer queries
  (research 1.10), which (c) gives without translating 650 lines of README into Russian.

### 3. Does the site host the articles and a comparison page now?

- **Options:** (a) build an article system now; (b) leave it until an article exists.
- **Answer:** (b). The page generator is written so a later slice can add Markdown-sourced pages
  (an `articles/` route with canonical URLs); no slice builds it now. A comparison page is also
  deferred: the research asks for "one dated, reproducible comparison page", which needs a method
  and measured numbers the maintainer has not chosen yet.
- **Why:** articles are hand-written by the maintainer; infrastructure without content is dead
  code.

### 4. What about the README "v0.3 ships" line?

- **Options:** (a) leave it until 0.3.0 is released; (b) remove the version claim now and put a
  "Try it" link to the site in its place.
- **Answer:** (b), in slice 09. The README never states which version ships what; the CHANGELOG
  does.
- **Why:** a README/registry mismatch is the first thing a commenter points out (research §0);
  a version-free sentence cannot go stale again.

### 5. Do the site's demos show the code on `main` or the published version?

- **Options:** (a) alias `frontstash/*` to `src/` and deploy on every push to `main` (ADR 24);
  (b) depend on the published package from npm; (c) alias to `src/` but deploy only when `main`
  equals the latest release (no pending changesets).
- **Answer:** (c); details in Q25 and ADR 28.
- **Why:** (a) shows unreleased features to people who then `npm i` and cannot find them; (b)
  needs a self-dependency bumped after every release and delays new demos; (c) keeps the code
  path of ADR 24 and still never shows what npm does not have.

---

## B. Site content and structure

### 6. Which pages?

- **Options:** (a) the four pages of ADR 24 (CSV with XLSX, Import, Storage, Download); (b) five
  pages, XLSX on its own.
- **Answer:** (b): **CSV export** (home), **XLSX export**, **CSV import**, **Storage**,
  **Downloads**.
- **Why:** XLSX answers its own query ("export xlsx without sheetjs") and has its own bundle-size
  point; a separate page gets its own title and description.

### 7. URL layout

- **Options:** (a) English at the root, Russian under `/ru/`, one folder per page; (b) a language
  folder for each language.
- **Answer:** (a), as llmmend: `/frontstash/`, `/frontstash/xlsx/`, `/frontstash/import/`,
  `/frontstash/storage/`, `/frontstash/download/`, and the same under `/frontstash/ru/`. Trailing
  slashes, `index.html` in each folder.
- **Why:** one pattern across the maintainer's sites; English canonical URLs stay short.

### 8. Titles and descriptions

- **Options:** (a) product titles ("frontstash: CSV"); (b) query-shaped titles.
- **Answer:** (b). English: "Why your CSV opens in one column in Excel, and how to export it
  correctly", "Export XLSX from the browser without SheetJS", "Import CSV from Excel and 1C in the
  browser: encoding, delimiter, dates", "localStorage that never crashes: private mode, quota,
  migrations", "Download files from the browser: ZIP, large files, clipboard". Russian: «Почему
  CSV открывается в одну колонку в Excel и как выгрузить его правильно», «Выгрузка XLSX из
  браузера без SheetJS», «Импорт CSV из Excel и 1С в браузере: кодировка, разделитель, даты»,
  «localStorage, который не роняет приложение: приватный режим, квота, миграции», «Скачивание
  файлов из браузера: ZIP, большие файлы, буфер обмена». Final wording is the implementer's within
  these queries; each has a unique `<title>`, `<meta name="description">` (≤ 160 chars) and `<h1>`.
- **Why:** research 1.10: SEO is ordinary pages that answer the queries people type («csv excel
  cyrillic»).

### 9. Which data does the CSV demo export?

- **Options:** (a) a made-up orders table written for the page; (b) the excel-compat fixture
  rows verbatim.
- **Answer:** (a) a small orders table (`site/src/data.ts`) with a Cyrillic customer name
  («Иван Петров»), a German one with umlauts («Jürgen Müller»), decimal totals (`1234.5`), a
  negative number, a date, a note with a comma, a quote and a line break, and a harmless
  `=HYPERLINK("https://example.com","Click me")` cell. The excel-compat fixture gains the same
  `=HYPERLINK(…)` value, so CI proves the cell stays text (slice 02).
- **Why:** a readable table sells the point; adding the cell to the CI fixture makes the page's
  claim tested rather than asserted.

### 10. What does "naive CSV" mean exactly?

- **Options:** (a) `rows.map(r => r.join(',')).join('\n')` with no quoting and no BOM; (b) a
  "reasonable" hand-written exporter with quoting.
- **Answer:** (a), shown verbatim on the page as the code being compared, downloaded as
  `text/csv;charset=utf-8` without a BOM.
- **Why:** it is the code the spec's problem statement quotes and what people copy from Stack
  Overflow; a strawman-free (b) would hide the BOM and delimiter problems only partly.

### 11. How does the page show the difference without Excel?

- **Options:** (a) instructions only; (b) maintainer-made Excel screenshots; (c) instructions plus
  a live "what Excel will roughly show" grid for both files, computed in the page.
- **Answer:** (c). The grid reads each downloaded file the way Excel does for the chosen locale:
  no BOM → bytes decoded as the ANSI code page (`windows-1252` for en/de, `windows-1251` for ru),
  split on the locale's list separator, formula cells marked "runs as a formula". It is computed
  with `parseCSV` using explicit `encoding` and `delimiter`, and labelled as an approximation with
  a link to the CI check (ADR 14). Numbered "open both in Excel" instructions follow for Excel on
  Windows (double-click, then Data → From Text/CSV) and Excel for Mac, with a note on where the
  list separator lives (Windows region settings). Screenshots are optional and can be added by the
  maintainer later (see slice 02, `Needs: maintainer`), with alt text.
- **Why:** most visitors will not open Excel; a visible difference in the page is the point of
  the stage-4 demo, and reusing `parseCSV` keeps it honest and dependency-free.

### 12. Locale and Cyrillic coverage on the CSV page

- **Options:** (a) one locale; (b) a locale select (en-US, de-DE, ru-RU) driving `locale` of
  `downloadCSV` and the preview, defaulting to the page language (en → en-US, ru → ru-RU).
- **Answer:** (b). Cyrillic coverage: the BOM is what fixes Cyrillic in the export (frontstash
  writes UTF-8 with a BOM); Windows-1251 is explained on the page as what Excel guesses without a
  BOM on a Russian system and is demonstrated with real files on the Import page (Q15). The demo
  does not offer a Windows-1251 export.
- **Why:** frontstash does not encode to Windows-1251 (spec §4.2), and a demo must only show what
  the library does.

### 13. XLSX page

- **Answer:** the same orders table through `downloadXLSX` with typed `number`, `date` and
  `datetime` columns, the `=HYPERLINK` cell exported as text, a "sheet name" input showing the
  sanitizing, and the bundle size of `{ toXLSX }` read at build time from the `size-limit` entry
  in `package.json` (never typed by hand).
- **Why:** sizes in the page cannot drift from the enforced budget.

### 14. Code snippets on pages

- **Options:** (a) snippets as strings in `i18n.mjs`; (b) snippets as real TypeScript files in
  `site/src/snippets/`, typechecked against `src/`, imported with Vite `?raw` for display.
- **Answer:** (b). Comments in snippets stay English on both languages (code is code).
- **Why:** a snippet that stops compiling fails `pnpm typecheck`, so it cannot drift from the API.

### 15. Import page

- **Answer:** a file input plus a drop zone (the input is the keyboard path) → `parseCSV` on
  `await file.arrayBuffer()`; shows detected `encoding` and `delimiter`, the header row and the
  first 100 rows in a table, with a note when there are more. Two sample buttons generate files in
  the browser: a 1C-style `windows-1251` file with `;` and a UTF-8 Excel file with `,` and a BOM
  (made-up data). Windows-1251 bytes come from a 66-letter Cyrillic map in site code (unit-tested
  by decoding with `TextDecoder('windows-1251')`). Files over 20 MB are refused with a message.
- **Why:** 1C imports are "a uniquely Russian pain" (research §3); generated samples avoid
  binary fixtures in the repo; the size cap keeps the tab responsive since `parseCSV` reads the
  whole input.

### 16. Storage page

- **Answer:** four live panels:
  1. **Survives reload:** a typed draft form saved with `createStore` (namespace
     `frontstash-demo`), a "Reload page" button, and a TTL countdown on one key.
  2. **Migrations:** "Write v1 data" stores a raw v1 envelope in the old shape; "Reload as v2"
     recreates the store with `version: 2` and `migrate`, showing the before and after JSON.
  3. **Quota and private mode:** a store over a custom `StorageLike` with a 4 KB fake quota shows
     `evict-expired`, `evict-lru` and `onError('quota')`; a backend that throws on `setItem` shows
     the memory fallback (`store.backend === 'memory'`). The page tells visitors to open it in a
     private window (Safari) to see the real thing and shows `isStorageAvailable('local')`.
  4. **Tab sync:** "open this page in another tab" with `subscribe` showing `source: 'other-tab'`.
     The async store (IndexedDB, Blob value, encryption) gets a fifth panel.
     A "Clear demo data" button removes everything under the demo namespaces.
- **Why:** these are the four claims of the storage pitch; a fake quota avoids filling the shared
  origin (Q31).

### 17. Downloads page

- **Answer:** `downloadJSON` with a sanitized file name input, `downloadZip` of the three demo
  exports, `saveStream` of a generated ~50 MB CSV stream (with a note on which browsers show a
  save dialog), and `copyToClipboard`.
- **Why:** completes ADR 24's page list with the released stage-2 download features.

### 18. Shared layout

- **Answer:** header with the site name, page navigation (`<nav>` with `aria-current`), a
  language switch (links with `hreflang`/`lang`), the install line `npm i frontstash` with a copy
  button, the main content, and a footer with: repository, npm, licence, the privacy line (Q20),
  and **More from nightlightmare** (Q37). Light and dark by `prefers-color-scheme` only, no toggle
  (nothing to store). System font stack, no web fonts.
- **Why:** the same skeleton as llmmend; no toggle means no client storage for chrome.

---

## C. Privacy and analytics

### 19. Analytics on the site?

- **Options:** (a) optional GoatCounter as in ADR 24 and llmmend; (b) none.
- **Answer:** (b). ADR 24's optional `GOATCOUNTER` variable is dropped (ADR 28).
- **Why:** the research gives no reason for page analytics: it says to "rely on GitHub referrers
  and Search Console instead" (§4). Without a reason, the instruction is no tracking scripts.

### 20. What does the page say about privacy?

- **Answer:** one line in the footer of every page: "Everything runs in your browser: files you
  open and data you type never leave it. No analytics, no cookies." On the Storage page add that
  demo data stays in this browser's storage for `nightlightmare.github.io` until "Clear demo data".
- **Why:** the Import page asks for real files; visitors need the promise up front.

### 21. Third-party requests

- **Options:** (a) allow CDNs (fonts, icons); (b) none, enforced.
- **Answer:** (b). Every page carries `<meta http-equiv="Content-Security-Policy"
  content="default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self';
  connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">` (GitHub Pages
  cannot set headers; `frame-ancestors` is ignored in a meta tag and is left out). The Playwright
  smoke test fails on any request to another origin.
- **Why:** no tracking also means no third-party resource that could track; the CSP makes the
  promise of Q20 checkable.

### 22. Search Console verification

- **Options:** (a) commit Google's HTML verification file; (b) a `google-site-verification` meta
  tag on the home pages from a repository variable `GOOGLE_SITE_VERIFICATION` (validated
  `[A-Za-z0-9_-]+`), absent when the variable is unset.
- **Answer:** (b).
- **Why:** keeps a per-account token out of the repo (it is copied to forks otherwise) and costs
  nothing when unset. Verification is not tracking: Google learns nothing from page views.

---

## D. Stack, build and deployment

### 23. Stack

- **Options:** (a) Vite + static HTML generated by `pages.mjs` + TypeScript per page (ADR 24,
  llmmend); (b) a docs framework (Astro, VitePress, Starlight).
- **Answer:** (a). `vite` is the only new dev dependency (latest major at implementation time).
  No UI framework: each page's script is plain TypeScript over the static HTML.
- **Why:** pages are few and hand-made; a framework adds dependencies, a second build system and
  a different pattern from llmmend.

### 24. Files and scripts

- **Answer:** `site/vite.config.mjs` (root `site/.pages`, base `/frontstash/`, aliases
  `frontstash` → `src/index.ts` and `frontstash/(storage|csv|download|xlsx)` →
  `src/$1/index.ts`, emits `sitemap.xml`, `llms.txt`, `llms-full.txt`), `site/pages.mjs`,
  `site/i18n.mjs`, `site/src/<page>.ts`, `site/src/snippets/*.ts`, `site/src/style.css`.
  `package.json` scripts `site:dev`, `site:build`, `site:preview`, `test:site`. `.gitignore` gains
  `site/.pages/` and `site/dist/`. `tsconfig.json` `include` gains `site`; oxlint and oxfmt cover
  it by default; `.oxlintrc.json` ignores `site/dist`, `.oxfmtrc.json` ignores `site/dist`.
- **Why:** ADR 24 / llmmend layout, with lint and types over everything committed.

### 25. When does the site deploy?

- **Options:** (a) every push to `main` (ADR 24); (b) from `release.yml` after publishing, as a
  reusable workflow; (c) `pages.yml` on push to `main` and manual dispatch, deploying only when
  `.changeset/` has no pending changesets (any `*.md` other than `README.md`), otherwise skipping
  with a job-summary note.
- **Answer:** (c); ADR 28. The release PR consumes the changesets, so its merge deploys the
  released code automatically; site-only fixes deploy right away whenever no release is pending.
  `workflow_dispatch` takes a `force` boolean (default `false`) for the maintainer to deploy
  anyway.
- **Why:** (b) couples the release job to Pages permissions and cannot deploy a site-only fix
  between releases; `GITHUB_TOKEN`-created releases cannot trigger an `on: release` workflow. (c)
  is one file and states the rule ("the site shows what npm has") in code.

### 26. Pages workflow details

- **Answer:** `.github/workflows/pages.yml`: `permissions: contents: read`; `concurrency: { group:
  pages, cancel-in-progress: false }`; job `gate` (the changeset check, output `deploy`); job
  `build` (`if: needs.gate.outputs.deploy == 'true'`, checkout, pnpm, Node 24, `pnpm install
  --frozen-lockfile`, `pnpm site:build` with `GOOGLE_SITE_VERIFICATION: ${{
  vars.GOOGLE_SITE_VERIFICATION }}`, `actions/upload-pages-artifact` of `site/dist`); job `deploy`
  (`needs: build`, `permissions: pages: write, id-token: write`, `environment: github-pages`,
  `actions/deploy-pages`). Action major versions match the ones `ci.yml` uses at implementation
  time.
- **Needs: maintainer** — Settings → Pages → Build and deployment → Source: **GitHub Actions**,
  before the first deploy.

### 27. What CI runs on pull requests

- **Answer:** in the `check` job: `pnpm site:build` (after `pnpm build`) and `pnpm check:docs`
  (Q33, Q35). In the `e2e` job: `pnpm test:site` (Chromium only) after `pnpm test:e2e`.
- **Why:** a broken site or stale `llms.txt` never reaches `main`; the site's browser coverage is
  a smoke test, the library's cross-browser coverage stays in `test:e2e`.

### 28. What stays out of the npm package?

- **Answer:** everything under `site/`, `.scratch/`, `docs/`, `scripts/` and `context7.json`;
  `files` stays `["dist"]` plus `llms.txt` and `llms-full.txt` (Q34). `pnpm check:publish` and a
  `npm pack --dry-run` listing in slice 07's acceptance criteria confirm it.
- **Why:** the site is a dev artefact; only files that help consumers ship.

### 29. Size budgets

- **Answer:** unchanged. `size-limit` measures `dist/*.js`; nothing in this pass touches `src/`.
  No budget for the site's own JS, but it may import only `frontstash` (no other runtime
  packages).
- **Why:** the site is not shipped; banning other runtime packages keeps it a fair showcase of
  "zero dependencies".

### 30. Release state

- **Answer:** no changesets in any slice. README and `package.json` metadata changes (slice 09)
  and `llms.txt`/`llms-full.txt` in `files` (slice 07) ride along with the next release; no
  version bump of their own.
- **Why:** docs and site changes are not user-facing API changes (repo rule).

### 31. The shared `nightlightmare.github.io` origin

- **Answer:** the demos keep all their data under the namespaces `frontstash-demo*` and the
  IndexedDB database `frontstash-demo`; nothing fills the real quota (Q16 uses a fake quota);
  "Clear demo data" removes only those keys and that database; cookies, if demonstrated, use
  `path: '/frontstash/'`.
- **Why:** the four project sites share `localStorage`, IndexedDB and cookies; a quota demo on
  the real storage would evict or break llmmend's playground state.

### 32. SEO plumbing

- **Answer:** per page: `<html lang>`, `canonical`, `hreflang` alternates (`en`, `ru`,
  `x-default` → English), Open Graph title/description/url, no `og:image` for now;
  `sitemap.xml` at `/frontstash/sitemap.xml` with `xhtml:link` alternates. No `robots.txt` (a
  project site cannot serve one at the host root).
- **Needs: maintainer** — Google Search Console: add a URL-prefix property
  `https://nightlightmare.github.io/frontstash/`, choose "HTML tag", put the token into the
  repository variable `GOOGLE_SITE_VERIFICATION`, re-run Pages, verify, then submit
  `https://nightlightmare.github.io/frontstash/sitemap.xml`.
- **Why:** research 1.10 and §5 ("Submit each to Google Search Console").

---

## E. AI-assistant files

### 33. Source of `llms.txt` and `llms-full.txt`

- **Options:** (a) move the API reference to `docs/api.md` as llmmend did, and generate from it;
  (b) generate from `README.md`, the existing single reference.
- **Answer:** (b); ADR 29. `scripts/llms.mjs` (write) and `--check` (fail when stale), run in
  `pnpm check:docs`. `llms-full.txt` is the README without the badge block and without the "More
  from nightlightmare" section, with relative links made absolute. `llms.txt` is: `# frontstash`,
  a blockquote from the README lead paragraph, a paragraph on install and subpaths, then one H2
  per subpath (`frontstash/storage`, `frontstash/csv`, `frontstash/download`, `frontstash/xlsx`)
  listing each README heading under it as `[heading](https://github.com/nightlightmare/frontstash#anchor):
  first sentence`, then `## Optional` with `llms-full.txt`, the CHANGELOG and the demo site. The
  Markdown heading parser is a small fenced-code-aware function in the script, not a dependency.
- **Why:** moving 400 lines out of the README is a docs restructure nobody asked for; the README
  is what npm, GitHub and Context7 show, so it is already the reference. The "Optional" H2 is kept
  for consistency with llmmend although the current llmstxt.org page no longer gives it a special
  meaning.

### 34. Where are the files published?

- **Options:** (a) repo root only; (b) repo root, npm package and site root.
- **Answer:** (b): committed at the repo root, added to `files` in `package.json` (assistants
  find them in `node_modules/frontstash/`), and emitted by the site build at
  `/frontstash/llms.txt` and `/frontstash/llms-full.txt`.
- **Why:** same as llmmend; three places, one generator, one check.

### 35. `context7.json`

- **Answer:** committed at the repo root:
  - `$schema`: `https://context7.com/schema/context7.json`
  - `projectTitle`: `frontstash`
  - `description`: "Typed browser storage (localStorage, sessionStorage, IndexedDB, cookies) with
    TTL, migrations and safe fallbacks; Excel-friendly CSV and XLSX export; CSV import from Excel
    and 1C; file downloads. Zero dependencies, SSR-safe." (factual, no slogan: Context7 rejects
    promotional text)
  - `excludeFolders`: `docs/adr`, `docs/design`, `docs/agents`, `.changeset`, `.github`,
    `.scratch`, `site`, `scripts`, `test`, `e2e`, `e2e-site`, `src`
  - `excludeFiles`: `CHANGELOG.md`, `LICENSE`, `CLAUDE.md`, `spec.md`, `excel-checklist.md`,
    `llms.txt`, `llms-full.txt`
  - `rules` (each ≤ 255 chars, no instructions that act against the user): import from subpaths
    and `frontstash/xlsx` only from its subpath; `set` returns `false` instead of throwing, pass
    `onError`; keep the default injection guard and BOM for Excel and never hand-build CSV with
    `join(',')`; use `delimiter: 'auto'` or the user's locale; use `createAsyncStore` for Blobs and
    large values; encryption protects data at rest, not against XSS; `download*` are no-ops on the
    server.
  - `url` and `public_key`: added by the maintainer when claiming.
    A `--check` in `pnpm check:docs` validates the file's limits (description ≤ 500, title ≤ 100,
    ≤ 50 rules of ≤ 255 chars, no unknown keys, `excludeFolders` exist; `site` and `e2e-site`
    are accepted before the site slice creates them, see ADR 29's amendment).
- **Why:** `docs/spec.md` describes future stages (`@frontstash/react`, Zustand adapters) as plans
  and the ADRs record superseded options; an assistant indexing them would suggest APIs that do
  not exist. `examples/` stay indexed (real Next.js and Nuxt usage). `llms*.txt` duplicate the
  README.
- **Needs: maintainer** — add `https://github.com/nightlightmare/frontstash` at
  `https://context7.com/add-library` (GitHub tab), open
  `https://context7.com/nightlightmare/frontstash`, click **Claim**, copy the JSON, and add its
  `"url": "https://context7.com/nightlightmare/frontstash"` and `"public_key": "pk_…"` to
  `context7.json` on `main`; or claim through the Context7 GitHub App and skip the two fields.
  After merging, refresh the library on its Context7 page.

### 36. Markdown twins of site pages (`page.md`)?

- **Options:** (a) emit `index.md` per page as llmstxt.org suggests; (b) no.
- **Answer:** (b). `llms.txt` points to the README, which is the reference.
- **Why:** the site pages are interactive demos; their Markdown twin would be a thin copy of the
  README sections they already link to.

---

## F. Cross-links, homepage and topics

### 37. "More from nightlightmare"

- **Answer:** README: a `## More from nightlightmare` section after `## Size` and before
  `## License`, three lines (llmmend, promisepilot, russkit) with the shared texts, each linking
  to `https://github.com/nightlightmare/<name>`; English only (the README has no translations).
  Site: the same three lines in the footer of every page, in English on English pages and in
  Russian on Russian pages (strings in `i18n.mjs`; links unchanged).
- **Why:** the shared section is given; the README has one language, the site two.

### 38. Repo homepage, `package.json` `homepage` and About

- **Answer:** the GitHub homepage and `package.json` `homepage` become
  `https://nightlightmare.github.io/frontstash/` (npm shows it as "Homepage"; the README stays
  reachable from the "Repository" link). About gains XLSX: "Store it, export it, download it:
  typed browser storage with TTL & migrations, CSV and XLSX that open correctly in Excel, one-line
  downloads." `docs/spec.md` §2 is updated to match.
- **Needs: maintainer** — after the first successful deploy:
  `gh repo edit nightlightmare/frontstash --homepage https://nightlightmare.github.io/frontstash/
  --description "<the About text above>"`.
- **Why:** research §5 repo prep; the site is the page that answers the search query.

### 39. Topics

- **Answer:** 20 topics (GitHub's maximum): `localstorage`, `sessionstorage`, `indexeddb`,
  `storage`, `ttl`, `typescript`, `csv`, `csv-export`, `csv-parser`, `csv-injection`, `excel`,
  `xlsx`, `export`, `download`, `file-download`, `bom`, `clipboard`, `zip`, `ssr`,
  `zero-dependency`.
- **Needs: maintainer** — `gh repo edit nightlightmare/frontstash --add-topic
  localstorage,sessionstorage,indexeddb,storage,ttl,typescript,csv,csv-export,csv-parser,csv-injection,excel,xlsx,export,download,file-download,bom,clipboard,zip,ssr,zero-dependency`.
- **Why:** the npm keywords plus the query words people search for (`csv-export`,
  `file-download`, `zero-dependency`).

---

## G. Accessibility, tests and docs

### 40. Accessibility bar

- **Answer:** WCAG 2.2 AA: semantic landmarks, one `<h1>` per page, every control labelled, the
  drop zone backed by a real `<input type="file">`, results announced in an `aria-live="polite"`
  region, tables with `<th scope>`, differences marked by text and not colour alone, visible focus,
  AA contrast in both colour schemes, the TTL countdown updating its text no more than once per
  second and respecting `prefers-reduced-motion` for any animation. Checked by `@axe-core/playwright`
  (new dev dependency) with zero violations of impact `serious` or `critical` on every page in both
  languages.
- **Why:** a public demo should be usable by everyone; axe catches the regressions a reviewer
  misses.

### 41. Test strategy

- **Answer:**
  - Unit (Vitest, `test/site/*.test.ts`): naive CSV builder, Excel-approximation preview, the
    Windows-1251 sample encoder (round trip through `TextDecoder`), i18n parity (every key in
    `en` and `ru`, no empty strings), page list ↔ sitemap, the changeset gate script, the
    `llms.mjs` generator on a small README fixture, `context7.json` limits. Coverage stays measured
    on `src/` only (the 90% thresholds are unchanged).
  - Browser (`playwright.site.config.ts`, `e2e-site/*.spec.ts`, Chromium, against `vite preview`
    of `site/dist`): every page in both languages loads with no console errors and no request to
    another origin, axe passes, navigation and language links resolve; per page, the main
    action produces the expected download or output (naive CSV without BOM and with `,`;
    frontstash CSV with BOM and `;` for ru-RU; XLSX is a ZIP whose sheet has the `HYPERLINK` text
    as a string; import of a generated 1251 sample reports `windows-1251` and `;`; storage value
    survives `page.reload()`).
  - CI: as Q27.
- **Why:** the site's logic is small and mostly glue; the expensive guarantees (Excel, browsers)
  are already in `compat:excel` and `test:e2e`.

### 42. Docs to update

- **Answer:** README ("Try it" link, "More from nightlightmare", version line), `docs/spec.md`
  §10 stage 4 (deploy gate, no analytics; done in this pass) and §2 (About, slice 09),
  `GLOSSARY.md` gains **Demo site** and **Release gate** (slice 01), `examples/README.md`
  unchanged. A short `site/README.md` is not needed: the header comments of `vite.config.mjs` and
  `pages.mjs` say how to run and deploy, as in llmmend.

---

## H. Slicing

### 43. How is the work split?

- **Answer:** nine slices in `.scratch/promo/`:
  - 01 site scaffold, layout, deploy gate and site tests (all five pages with their text and
    snippets, no interactive demos yet);
  - 02 CSV export demo, 03 XLSX demo, 04 import demo, 05 storage demo, 06 downloads demo, each
    depending only on 01 and runnable in parallel;
  - 07 `llms.txt` / `llms-full.txt` (generator and package files independent; site emission
    depends on 01);
  - 08 `context7.json` (independent);
  - 09 README: version line, "Try it", "More from nightlightmare", homepage, About and topics
    (independent).
    SEO plumbing and the Search Console steps live in 01, since every page exists from 01 on.
- **Why:** PR-sized pieces; the four independent tracks (01, 07, 08, 09) can start at once.
