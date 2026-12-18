// Writes llms.txt (a short index for AI coding assistants, https://llmstxt.org) and llms-full.txt
// (the whole README as plain reference) from README.md, so they never drift from it (ADR 29).
// Both ship in the npm package, where assistants find them in node_modules/frontstash/.
//
//   node scripts/llms.mjs           write both files
//   node scripts/llms.mjs --check   fail if either is stale (part of `pnpm check:docs`)
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const REPO = 'https://github.com/nightlightmare/frontstash'
export const SITE = 'https://nightlightmare.github.io/frontstash/'
const CROSS_LINKS = 'More from nightlightmare'
// README H2 sections that are not feature guides.
const NOT_GUIDES = new Set(['API', 'Size', CROSS_LINKS, 'License'])

/** GitHub's heading anchor: lower case, punctuation and backticks dropped, spaces to hyphens. */
export function githubAnchor(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-')
}

/**
 * Headings outside fenced code, with GitHub's anchors (a repeated anchor gets `-1`, `-2`, …).
 * `line` is the 0-based index of the heading line.
 */
export function parseHeadings(markdown) {
  const headings = []
  const seen = new Map()
  let fence
  markdown.split('\n').forEach((line, i) => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (fence) {
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        !/\S/.test(line.trim().slice(marker.length))
      )
        fence = undefined
      return
    }
    if (marker) {
      fence = marker
      return
    }
    const m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (!m) return
    const base = githubAnchor(m[2])
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    headings.push({
      level: m[1].length,
      text: m[2],
      line: i,
      anchor: count ? `${base}-${count}` : base,
    })
  })
  return headings
}

/** Markdown links become their text; emphasis markers go. */
const plain = (text) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '')

/**
 * The first sentence of the first prose paragraph from line `start` up to the next heading,
 * skipping code, tables, lists and quotes. A trailing colon is dropped.
 */
export function firstSentence(lines, start) {
  let fence = false
  const paragraph = []
  for (const line of lines.slice(start)) {
    if (!fence && /^#{1,6}\s/.test(line)) break
    if (/^ {0,3}(```|~~~)/.test(line)) {
      if (paragraph.length) break
      fence = !fence
      continue
    }
    if (fence) continue
    const prose = line.trim() && !/^\s*([-*+>|]|\d+\.\s)/.test(line)
    if (prose) paragraph.push(line.trim())
    else if (paragraph.length) break
  }
  const text = plain(paragraph.join(' '))
  const sentence = text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text
  return sentence.replace(/:$/, '')
}

/** Relative link targets outside code become absolute GitHub URLs (npm and llms readers need them). */
export function absoluteLinks(markdown) {
  let fence = false
  return markdown
    .split('\n')
    .map((line) => {
      if (/^ {0,3}(```|~~~)/.test(line)) fence = !fence
      if (fence) return line
      return line.replace(/\]\(([^)\s]+)\)/g, (all, target) => {
        if (/^[a-z][a-z\d+.-]*:/i.test(target)) return all
        if (target.startsWith('#')) return `](${REPO}${target})`
        return `](${REPO}/blob/main/${target.replace(/^\.?\//, '')})`
      })
    })
    .join('\n')
}

/** The README without the badge block and the cross-link section, links absolute. */
export function buildFull(readme) {
  const lines = readme.split('\n')
  const headings = parseHeadings(readme)
  const cross = headings.find((h) => h.level === 2 && h.text === CROSS_LINKS)
  if (cross) {
    const next = headings.find((h) => h.line > cross.line && h.level <= 2)
    lines.splice(cross.line, (next ? next.line : lines.length) - cross.line)
  }
  // Badges: the lines starting with `[![` right after the H1, and the blank line after them.
  const h1 = lines.findIndex((l) => l.startsWith('# '))
  let i = h1 + 1
  while (i < lines.length && lines[i].trim() === '') i++
  let end = i
  while (end < lines.length && lines[end].startsWith('[![')) end++
  if (end > i) {
    while (end < lines.length && lines[end].trim() === '') end++
    lines.splice(h1 + 1, end - h1 - 1, '')
  }
  return absoluteLinks(lines.join('\n'))
}

/** The functions each subpath exports, from the README "API" table: `{ 'frontstash/csv': '…' }`. */
function apiTable(lines) {
  const table = {}
  for (const line of lines) {
    const m = line.match(/^\|\s*`(frontstash\/[\w-]+)`\s*\|\s*(.*?)\s*\|\s*$/)
    if (m && !(m[1] in table)) table[m[1]] = m[2].replace(/`/g, '')
  }
  return table
}

/** The llmstxt.org index: summary, guides, one section per subpath, optional links. */
export function buildIndex(readme) {
  const full = buildFull(readme)
  const lines = full.split('\n')
  const headings = parseHeadings(full)
  const link = (h, note) => `- [${h.text}](${REPO}#${h.anchor}): ${note}`
  const h1 = headings.find((h) => h.level === 1)
  const lead = h1 ? firstParagraph(lines, h1.line + 1) : ''

  const out = [
    '# frontstash',
    '',
    `> ${lead}`,
    '',
    'Install with `npm i frontstash`. Import from `frontstash/storage`, `frontstash/csv` or `frontstash/download`, or from the root `frontstash` (tree-shakable); `frontstash/xlsx` is only available from its own subpath. Failures are soft: storage that is unavailable, full or corrupt does not throw (`get` returns `undefined`, `set` returns `false`) and is reported through `onError`, and `download*` calls are no-ops on the server.',
    '',
    '## Guides',
    '',
  ]
  const h2s = headings.filter((h) => h.level === 2)
  // Feature sections and their subsections (`### ZIP archives` under the downloads guide).
  let guide = false
  for (const h of headings) {
    if (h.level === 2) guide = !NOT_GUIDES.has(h.text)
    if (guide && (h.level === 2 || h.level === 3))
      out.push(link(h, firstSentence(lines, h.line + 1)))
  }

  const api = h2s.find((h) => h.text === 'API')
  if (api) {
    const end = h2s.find((h) => h.line > api.line)?.line ?? lines.length
    const table = apiTable(lines.slice(api.line, end))
    let inSubpath = false
    for (const h of headings.filter((x) => x.line > api.line && x.line < end)) {
      const subpath = h.level === 3 && h.text.match(/^`(frontstash\/[\w-]+)`$/)?.[1]
      if (subpath) {
        out.push('', `## ${subpath}`, '')
        out.push(link(h, table[subpath] ?? firstSentence(lines, h.line + 1)))
        inSubpath = true
      } else if (h.level <= 3) inSubpath = false
      else if (inSubpath) out.push(link(h, firstSentence(lines, h.line + 1)))
    }
  }

  out.push(
    '',
    '## Optional',
    '',
    `- [Full README in one file](${REPO}/blob/main/llms-full.txt): the whole reference without badges and cross-links`,
    `- [Changelog](${REPO}/blob/main/CHANGELOG.md): what changed in each release`,
    `- [Live demos](${SITE}): CSV and XLSX export, CSV import and storage running in the browser`,
    '',
  )
  return out.join('\n')
}

/** The first prose paragraph after `start`, joined into one line, without emphasis and links. */
function firstParagraph(lines, start) {
  const paragraph = []
  for (const line of lines.slice(start)) {
    if (line.trim()) paragraph.push(line.trim())
    else if (paragraph.length) break
  }
  return plain(paragraph.join(' '))
}

/** Writes or checks both files in `root`; returns the names of stale files in check mode. */
export function run(root, check) {
  const readme = readFileSync(new URL('README.md', root), 'utf8')
  const files = { 'llms.txt': buildIndex(readme), 'llms-full.txt': buildFull(readme) }
  const stale = []
  for (const [name, content] of Object.entries(files)) {
    const url = new URL(name, root)
    if (!check) writeFileSync(url, content)
    else if (!existsSync(url) || readFileSync(url, 'utf8') !== content) stale.push(name)
  }
  return stale
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  const stale = run(new URL('../', import.meta.url), check)
  if (stale.length) {
    console.error(`${stale.join(', ')} out of date: run node scripts/llms.mjs`)
    process.exit(1)
  }
  console.log(
    check ? 'llms ok: llms.txt and llms-full.txt match README.md' : 'wrote llms.txt, llms-full.txt',
  )
}
