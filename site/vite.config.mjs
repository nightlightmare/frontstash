// The demo site (docs/spec.md §10 stage 4, ADRs 24 and 28): static pages from pages.mjs, scripts
// from site/src, and the package from src/, so the demos run the code in this checkout.
//
//   pnpm site:dev       serve at http://localhost:5173/frontstash/
//   pnpm site:build     build into site/dist; GOOGLE_SITE_VERIFICATION=<token> adds the Search
//                       Console meta tag to the two home pages
//   pnpm site:preview   serve site/dist at http://localhost:4173/frontstash/
//
// Deployed to https://nightlightmare.github.io/frontstash/ by .github/workflows/pages.yml on push
// to main, only when no changesets are pending (the release gate of ADR 28), so the site shows
// the code npm has. CI builds it on every pull request.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { BASE, sitemap, writePages } from './pages.mjs'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig(({ command, isPreview }) => {
  const input = writePages(here('.pages'), {
    verification: process.env.GOOGLE_SITE_VERIFICATION,
    dev: command === 'serve' && !isPreview,
  })
  return {
    root: here('.pages'),
    base: BASE,
    resolve: {
      alias: [
        { find: /^frontstash$/, replacement: here('../src/index.ts') },
        {
          find: /^frontstash\/(storage|csv|download|xlsx)$/,
          replacement: here('../src/$1/index.ts'),
        },
      ],
    },
    server: { fs: { allow: [here('..')] } },
    build: {
      outDir: here('dist'),
      emptyOutDir: true,
      rollupOptions: { input },
    },
    plugins: [
      {
        name: 'frontstash-site-files',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() })
        },
      },
    ],
  }
})
