# frontstash examples

Minimal apps that use frontstash during server-side rendering. CI builds each one and checks the
server-rendered HTML (`ssr-examples` job, [ADR 15](../docs/adr/0015-ssr-framework-examples.md)).

| Example            | Framework                   |
| ------------------ | --------------------------- |
| [`nextjs`](nextjs) | Next.js (app router), React |
| [`nuxt`](nuxt)     | Nuxt, Vue                   |

Each page, on the server, creates a store (it falls back to memory), renders a Russian-locale CSV
with `toCSV`, calls `downloadCSV` (a no-op there) and renders a client component that reads a
theme from `localStorage` only after hydration.

The examples are standalone projects, not part of the package: they are not published and add no
dependencies to it. They install frontstash from the repository root (`file:../..`), that is, the
built `dist` as it would be published.

## Run locally

```bash
pnpm install && pnpm build                 # in the repository root
cd examples/nextjs                         # or examples/nuxt
pnpm install --ignore-workspace
pnpm build && pnpm start                   # or `pnpm dev`
```

`pnpm install` copies the built package, so after rebuilding the root run
`pnpm install --ignore-workspace --force` in the example again.

SSR smoke test, from the repository root after building an example:

```bash
pnpm smoke:ssr examples/nextjs
```
