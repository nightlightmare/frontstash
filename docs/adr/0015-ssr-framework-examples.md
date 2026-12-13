# 15. SSR framework examples: standalone apps in `examples/`

Date: 2026-12-14 · Status: accepted

## Context

`docs/spec.md` §6.5 asks for an SSR smoke test in Next.js (app router) and Nuxt in `examples/`,
run in CI. The plain-Node SSR test (`test/ssr.test.ts`, `scripts/smoke.mjs`) already covers import
safety; frameworks add bundling (`exports` conditions, ESM/CJS), client components that also
render on the server, and hydration. Open points: how examples get the package, how they stay out
of it, and what "SSR works" means.

## Decision

- **Standalone projects**, not a pnpm workspace: each example has its own `package.json` and
  lockfile and is installed with `--ignore-workspace`. The package's `devDependencies`, lockfile
  and published `files` (`dist` only) do not change; the root size, lint and typecheck do not see
  framework code (oxlint and oxfmt still check the source files).
- **`"frontstash": "file:../.."`**: pnpm copies the root package as it would be packed (the
  `files` list), so the examples use the built `dist` through `exports`, like a consumer. CI
  builds the root first. A `file:` dependency has no integrity hash, so `--frozen-lockfile` keeps
  working when `dist` changes.
- **What each page does on the server**: `createStore` (must report the `memory` backend and keep
  a value), `toCSV` with `locale: 'ru-RU'`, `downloadCSV` (must be a no-op), and a client
  component that creates a store at module scope and renders the default theme on the server,
  reading storage only after hydration (`useSyncExternalStore` with a server snapshot in React,
  `onMounted` in Vue). Next renders the page dynamically (`force-dynamic`) so the check runs on a
  request, not only at build time.
- **Smoke test** (`examples/smoke-ssr.mjs`, `pnpm smoke:ssr <dir>`): starts the production build
  with `pnpm start` on a free port, requires HTTP 200 and five markers in the decoded HTML.
  No browser: hydration is not checked here; real-browser behaviour is the e2e job's.
- **CI**: an `ssr-examples` job with a `[nextjs, nuxt]` matrix on Node 24, using the latest
  majors at the time (Next 16, Nuxt 4), pinned by the example lockfiles.

## Consequences

Framework updates need a lockfile refresh in the example (`pnpm update --ignore-workspace`),
not a package release. Examples are documentation too: they show the SSR-safe patterns users need.
