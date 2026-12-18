# 28. Demo site: deploy only released code, no analytics, no third-party requests

Date: 2026-12-18 · Status: accepted; amends [ADR 24](0024-demo-site-github-pages.md) (deploy
trigger, analytics)

## Context

ADR 24 deploys the site on every push to `main`, with `frontstash/*` aliased to `src/`. On
2026-12-18 `main` carries five unreleased `minor` changesets, so that site would demo XLSX,
`saveStream` and `copyToClipboard` to visitors whose `npm i frontstash` gets 0.2.0 without them.
The promotion research (`packages-portfolio` `docs/research/promotion.md` §0) names exactly this
kind of README/registry mismatch as the first thing commenters point out.

ADR 24 also allows an optional GoatCounter counter. The research gives no reason for page
analytics and recommends GitHub referrers and Search Console instead (§4).

The site lives on `nightlightmare.github.io`, one origin shared by all four of the maintainer's
project sites, so their `localStorage`, IndexedDB and cookies are shared.

## Decision

- **Release gate.** `.github/workflows/pages.yml` runs on push to `main` and on
  `workflow_dispatch`. A first job checks `.changeset/` for pending changesets (any `*.md` other
  than `README.md`). With none, the site builds from `src/` (as ADR 24) and deploys; with some, the
  run ends without deploying and says so in the job summary. The release PR consumes the
  changesets, so merging it deploys the released code; site-only fixes deploy immediately when no
  release is pending. `workflow_dispatch` has a `force` input for the maintainer to override.
- **No analytics.** No counter, no tracking script, no cookies. The `GOATCOUNTER` variable of ADR
  24 is not used.
- **No third-party requests.** Every page has a `Content-Security-Policy` meta tag limiting all
  fetches to `'self'`; the site's Playwright test fails on any request to another origin. The
  only optional external value is the `google-site-verification` meta tag from the
  `GOOGLE_SITE_VERIFICATION` repository variable (no request is made by it).
- **Shared origin.** Demos keep data under `frontstash-demo*` namespaces and a `frontstash-demo`
  IndexedDB database, never fill the real storage quota (the quota demo uses a fake-quota
  `StorageLike`), and clear only their own data.

## Alternatives considered

- Deploy from `release.yml` after publishing (a reusable Pages workflow): ties the release job to
  Pages permissions and cannot ship a site-only fix between releases. An `on: release` trigger
  does not work, since releases created with `GITHUB_TOKEN` start no workflows.
- Build the site against the published package (a `npm:frontstash@x` dev dependency): needs a
  bump after every release and cannot show a new feature until a follow-up PR.

## Consequences

Until 0.3.0 is released the site does not deploy by itself (the maintainer can force it). Demos
for a new feature can merge with the feature; they go live with its release. The site states its
privacy promise in the footer, and CI enforces it.
