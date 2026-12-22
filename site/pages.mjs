// Writes the demo site's static pages: one per language and page, each with its own title,
// description, `<h1>`, canonical URL and links to its translations, so search engines index every
// page in both languages. vite.config.mjs calls `writePages` before building; the output
// (site/.pages/) is not committed. Design: docs/design/promo.md Q6–Q8, Q18–Q22, Q32.
//
// A page is a `{ lang, id, path, body }` entry from `pageList()`. A later source of pages (for
// example Markdown articles) only has to add entries with their own `body`.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { csvDemo } from './demos/csv.mjs'
import { importDemo } from './demos/import.mjs'
import { xlsxDemo } from './demos/xlsx.mjs'
import { escape, inline } from './html.mjs'
import { LANGS, MORE, PAGES, STRINGS } from './i18n.mjs'

export { escape, inline }

export const ORIGIN = 'https://nightlightmare.github.io'
export const BASE = '/frontstash/'
const GITHUB = 'https://github.com/nightlightmare'
const REPO = `${GITHUB}/frontstash`
const NPM = 'https://www.npmjs.com/package/frontstash'

/** The README section each page links to for the full reference. */
const README_ANCHORS = {
  csv: 'csv-that-excel-actually-understands',
  xlsx: 'straight-to-excel-xlsx',
  import: 'import-csv-from-excel-and-1c',
  storage: 'typed-storage-with-ttl-migrations-and-tab-sync',
  download: 'downloads-in-one-line',
}

/**
 * All fetches go to the site itself (ADR 28). GitHub Pages cannot set headers, so this is a meta
 * tag; `frame-ancestors` is ignored there and left out.
 */
export const CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
  "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

/** The page's path below BASE: English at the root, Russian under `ru/`, CSV export at the top. */
export const pagePath = (lang, id) =>
  `${lang === 'en' ? '' : `${lang}/`}${id === 'csv' ? '' : `${id}/`}`

/** The page's absolute URL. */
export const pageUrl = (lang, id) => `${ORIGIN}${BASE}${pagePath(lang, id)}`

/** Every page of the site, in sitemap order. */
export const pageList = () =>
  LANGS.flatMap((lang) => PAGES.map((id) => ({ lang, id, path: pagePath(lang, id) })))

/**
 * The Search Console meta tag, only for a token that looks like one (letters, digits, `_`, `-`),
 * so a repository variable can never inject markup. Empty otherwise.
 */
export function verificationTag(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]+$/.test(token)
    ? `<meta name="google-site-verification" content="${token}" />`
    : ''
}

const alternates = (id) =>
  [
    ...LANGS.map((l) => `    <link rel="alternate" hreflang="${l}" href="${pageUrl(l, id)}" />`),
    `    <link rel="alternate" hreflang="x-default" href="${pageUrl('en', id)}" />`,
  ].join('\n')

/** The size-limit entry whose budget the XLSX page shows. */
export const TO_XLSX_ENTRY = 'frontstash/xlsx { toXLSX }'

/** The repository's package.json, read at build time. */
export const readPackage = () =>
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/**
 * The `limit` of the `size-limit` entry `name` in `pkg` (e.g. `2.75 kB`). Throws when the entry
 * or its limit is missing, so the site fails to build instead of showing a made-up number.
 */
export function sizeLimit(pkg, name) {
  const entry = pkg?.['size-limit']?.find?.((e) => e.name === name)
  if (typeof entry?.limit !== 'string' || !entry.limit.trim())
    throw new Error(`site: package.json has no size-limit entry "${name}" with a limit`)
  return entry.limit
}

/**
 * Each interactive demo: `(lang, ctx) => { demo, after }`, the HTML inside the demo section and
 * the sections that follow it. Pages without one show the "on its way" note.
 */
const DEMOS = { csv: csvDemo, xlsx: xlsxDemo, import: importDemo }

/** The body of a demo page: intro, the demo, the code snippet. */
function demoBody(lang, id, pkg) {
  const t = STRINGS[lang]
  const ctx = {
    repo: REPO,
    href: (page) => `${BASE}${pagePath(lang, page)}`,
    sizes: { toXLSX: sizeLimit(pkg, TO_XLSX_ENTRY) },
  }
  const { demo, after = '' } = DEMOS[id]?.(lang, ctx) ?? {
    demo: `\n        <p class="note">${escape(t.demoSoon)}</p>`,
  }
  return `
      ${t.intro[id].map((p) => `<p>${inline(p)}</p>`).join('\n      ')}
      <section class="demo" id="demo" aria-labelledby="demo-heading">
        <h2 id="demo-heading">${escape(t.demo[id])}</h2>${demo}
      </section>${after}
      <section aria-labelledby="code-heading">
        <h2 id="code-heading">${escape(t.useInCode)}</h2>
        <pre class="snippet"><code id="snippet" lang="en"></code></pre>
        <noscript><p class="note">${escape(t.noscript)}</p></noscript>
        <p><a href="${REPO}#${README_ANCHORS[id]}">${escape(t.readme)}</a></p>
      </section>`
}

/** One page's full HTML. `pkg` is the package.json the sizes come from (default: the repo's). */
export function page(
  { lang, id, path },
  { verification = '', dev = false, pkg = readPackage() } = {},
) {
  const t = STRINGS[lang]
  // site/src/ is outside Vite's root: the build resolves it relative to the page's file, the dev
  // server only through its /@fs/ prefix.
  const src = dev
    ? `/@fs${fileURLToPath(new URL('src/', import.meta.url))}`
    : `${'../'.repeat(path.split('/').length)}src/`
  const home = id === 'csv'
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />${
      // Vite's dev server injects CSS as <style> elements, which the CSP would block.
      dev ? '' : `\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`
    }
    <title>${escape(t.title[id])}</title>
    <meta name="description" content="${escape(t.description[id])}" />
    <link rel="canonical" href="${pageUrl(lang, id)}" />
${alternates(id)}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="frontstash" />
    <meta property="og:title" content="${escape(t.title[id])}" />
    <meta property="og:description" content="${escape(t.description[id])}" />
    <meta property="og:url" content="${pageUrl(lang, id)}" />
    <meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'ru_RU'}" />
    <meta name="color-scheme" content="light dark" />${
      home && verification ? `\n    ${verification}` : ''
    }
    <link rel="icon" href="data:," />
    <link rel="stylesheet" href="${src}style.css" />
    <script type="module" src="${src}${id}.ts"></script>
  </head>
  <body>
    <a class="skip" href="#main">${escape(t.skip)}</a>
    <header>
      <div class="bar">
        <p class="brand"><a href="${BASE}${pagePath(lang, 'csv')}">frontstash</a></p>
        <nav class="lang" id="languages" aria-label="${escape(t.languageLabel)}">${LANGS.map((l) =>
          l === lang
            ? `<span aria-current="true" lang="${l}">${escape(STRINGS[l].langName)}</span>`
            : `<a href="${BASE}${pagePath(l, id)}" hreflang="${l}" lang="${l}">${escape(STRINGS[l].langName)}</a>`,
        ).join(' ')}</nav>
      </div>
      <p class="tagline">${escape(t.tagline)}</p>
      <div class="install">
        <span class="visually-hidden">${escape(t.install)}:</span>
        <code id="install">npm i frontstash</code>
        <button id="copy-install" type="button" data-copied="${escape(t.copied)}" data-failed="${escape(t.copyFailed)}">${escape(t.copy)}</button>
        <span id="copy-status" role="status"></span>
      </div>
      <nav id="pages" aria-label="${escape(t.navLabel)}">
        <ul>${PAGES.map((p) =>
          p === id
            ? `<li><a href="${BASE}${pagePath(lang, p)}" aria-current="page">${escape(t.nav[p])}</a></li>`
            : `<li><a href="${BASE}${pagePath(lang, p)}">${escape(t.nav[p])}</a></li>`,
        ).join('')}</ul>
      </nav>
    </header>
    <main id="main">
      <h1>${escape(t.h1[id])}</h1>${demoBody(lang, id, pkg)}
    </main>
    <footer>
      <p>
        <a href="${REPO}">${escape(t.repo)}</a> ·
        <a href="${NPM}">${escape(t.npm)}</a> ·
        <a href="${REPO}/blob/main/LICENSE">${escape(t.licence)}</a>
      </p>
      <p>${escape(t.privacy)}</p>
      <h2>${escape(t.moreFrom)}</h2>
      <ul>${MORE.map(
        (name) =>
          `\n        <li><a href="${GITHUB}/${name}">${name}</a>: ${escape(t.more[name])}</li>`,
      ).join('')}
      </ul>
    </footer>
  </body>
</html>
`
}

/**
 * Writes every page into `dir` and returns their paths, for Vite's build input. `verification`
 * is the raw `GOOGLE_SITE_VERIFICATION` value (validated here); `dev` drops the CSP for Vite's
 * dev server.
 */
export function writePages(dir, { verification, dev = false } = {}) {
  rmSync(dir, { recursive: true, force: true })
  const options = { verification: verificationTag(verification), dev, pkg: readPackage() }
  const inputs = {}
  for (const entry of pageList()) {
    const file = `${dir}/${entry.path}index.html`
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, page(entry, options))
    inputs[`${entry.lang}-${entry.id}`] = file
  }
  return inputs
}

/** sitemap.xml with every page and its translations. */
export function sitemap() {
  const entries = pageList().map(
    ({ lang, id }) => `  <url>
    <loc>${pageUrl(lang, id)}</loc>
${[...LANGS.map((l) => [l, l]), ['x-default', 'en']]
  .map(
    ([hreflang, l]) =>
      `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${pageUrl(l, id)}" />`,
  )
  .join('\n')}
  </url>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`
}
