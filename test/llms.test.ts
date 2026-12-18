// The llms.txt / llms-full.txt generator (ADR 29, docs/design/promo.md Q33).
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  REPO,
  absoluteLinks,
  buildFull,
  buildIndex,
  firstSentence,
  githubAnchor,
  parseHeadings,
  run,
} from '../scripts/llms.mjs'

const fixture = `# 🗄️ demo

[![npm](https://img.shields.io/npm/v/demo)](https://www.npmjs.com/package/demo)
[![ci](https://example.com/ci.svg)](https://example.com/ci)

**Store it.** A small library for tests.

## Typed storage

\`\`\`ts
## not a heading
\`\`\`

Stores keep values. They never throw.

### ZIP archives

See [the checklist](docs/excel-checklist.md) and [cookies](#cookies-for-ssr):

## API

| Import         | Functions        |
| -------------- | ---------------- |
| \`frontstash/csv\` | \`toCSV\`, \`parseCSV\` |

### \`frontstash/csv\`

Writes CSV.

#### \`parseCSV\` (detection)

- a list item
Detects the delimiter. Then more.

## More from nightlightmare

- [other](https://github.com/nightlightmare/other): another library

## License

MIT
`

describe('githubAnchor', () => {
  it('lower-cases, drops punctuation and backticks, turns spaces into hyphens', () => {
    expect(githubAnchor('SSR (Next.js, Nuxt)')).toBe('ssr-nextjs-nuxt')
    expect(githubAnchor('`frontstash/storage`')).toBe('frontstashstorage')
    expect(githubAnchor('`createAsyncStore` (IndexedDB)')).toBe('createasyncstore-indexeddb')
    expect(githubAnchor('Large data: IndexedDB')).toBe('large-data-indexeddb')
    expect(githubAnchor('Import CSV from Excel and 1C')).toBe('import-csv-from-excel-and-1c')
    expect(githubAnchor('snake_case and-hyphens')).toBe('snake_case-and-hyphens')
  })
})

describe('parseHeadings', () => {
  it('skips headings inside code fences and numbers repeated anchors', () => {
    const md = '# A\n```md\n# B\n~~~\n## C\n```\n## A\n~~~\n```\n~~~\n### A'
    expect(parseHeadings(md)).toEqual([
      { level: 1, text: 'A', line: 0, anchor: 'a' },
      { level: 2, text: 'A', line: 6, anchor: 'a-1' },
      { level: 3, text: 'A', line: 10, anchor: 'a-2' },
    ])
  })
})

describe('firstSentence', () => {
  it('skips code, lists and tables, drops links and a trailing colon', () => {
    const lines = ['', '```', 'code.', '```', '- item.', '| a | b |', 'See [x](y) here:', '']
    expect(firstSentence(lines, 0)).toBe('See x here')
    expect(firstSentence(['Wrapped', 'line. Second.'], 0)).toBe('Wrapped line.')
    expect(firstSentence(['## Next', 'text.'], 0)).toBe('')
  })
})

describe('absoluteLinks', () => {
  it('rewrites relative targets and anchors, leaves URLs and code alone', () => {
    const md =
      '[a](docs/x.md) [b](./y) [c](#z) [d](https://e.com) [m](mailto:a@b.c)\n```\n[f](g)\n```'
    expect(absoluteLinks(md)).toBe(
      `[a](${REPO}/blob/main/docs/x.md) [b](${REPO}/blob/main/y) [c](${REPO}#z) [d](https://e.com) [m](mailto:a@b.c)\n\`\`\`\n[f](g)\n\`\`\``,
    )
  })
})

describe('buildFull', () => {
  const full = buildFull(fixture)

  it('strips the badge block and the cross-link section', () => {
    expect(full).not.toContain('[![')
    expect(full).not.toContain('More from nightlightmare')
    expect(full).not.toContain('another library')
    expect(full).toMatch(/^# 🗄️ demo\n\n\*\*Store it\.\*\*/)
    expect(full).toContain('## License\n\nMIT\n')
  })

  it('makes relative links absolute', () => {
    expect(full).toContain(`(${REPO}/blob/main/docs/excel-checklist.md)`)
    expect(full).toContain(`(${REPO}#cookies-for-ssr)`)
  })

  it('leaves a README without badges or cross-links unchanged', () => {
    expect(buildFull('# x\n\ntext\n')).toBe('# x\n\ntext\n')
  })
})

describe('buildIndex', () => {
  const index = buildIndex(fixture)

  it('starts with an H1 and a blockquote from the lead paragraph', () => {
    expect(index).toMatch(/^# frontstash\n\n> Store it\. A small library for tests\.\n/)
  })

  it('links guides, subpaths and their sub-headings with first sentences', () => {
    expect(index).toContain(
      `## Guides\n\n- [Typed storage](${REPO}#typed-storage): Stores keep values.\n- [ZIP archives](${REPO}#zip-archives): See the checklist and cookies\n`,
    )
    expect(index).toContain(
      `## frontstash/csv\n\n- [\`frontstash/csv\`](${REPO}#frontstashcsv): toCSV, parseCSV\n- [\`parseCSV\` (detection)](${REPO}#parsecsv-detection): Detects the delimiter.\n`,
    )
    expect(index).not.toContain('not a heading')
    expect(index).not.toContain('[License]')
    expect(index).toMatch(
      /## Optional\n\n.*llms-full\.txt.*\n.*CHANGELOG\.md.*\n.*nightlightmare\.github\.io\/frontstash\//,
    )
  })
})

describe('the committed files', () => {
  const root = new URL('../', import.meta.url)
  const readme = readFileSync(new URL('README.md', root), 'utf8')

  it('link only to anchors that exist in README.md', () => {
    const anchors = new Set(parseHeadings(readme).map((h) => h.anchor))
    const index = readFileSync(new URL('llms.txt', root), 'utf8')
    const links = [...index.matchAll(/\]\((https:[^)]+)\)/g)].map((m) => m[1] as string)
    const toReadme = links.filter((l) => l.startsWith(`${REPO}#`))
    expect(toReadme.length).toBeGreaterThan(10)
    for (const link of toReadme) expect(anchors).toContain(link.slice(REPO.length + 1))
    for (const subpath of ['storage', 'csv', 'download', 'xlsx'])
      expect(index).toContain(`\n## frontstash/${subpath}\n`)
  })

  it('are up to date (pnpm check:docs)', () => {
    expect(run(root, true)).toEqual([])
  })
})

describe('run', () => {
  it('writes both files, then reports them stale after a README heading change', () => {
    const dir = mkdtempSync(join(tmpdir(), 'llms-'))
    const root = pathToFileURL(`${dir}/`)
    writeFileSync(join(dir, 'README.md'), fixture)
    expect(run(root, true)).toEqual(['llms.txt', 'llms-full.txt'])
    expect(run(root, false)).toEqual([])
    expect(run(root, true)).toEqual([])
    writeFileSync(join(dir, 'README.md'), fixture.replace('## Typed storage', '## Typed stores'))
    expect(run(root, true)).toEqual(['llms.txt', 'llms-full.txt'])
  })
})
