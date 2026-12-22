import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CSP,
  inline,
  page,
  pageList,
  pagePath,
  pageUrl,
  sitemap,
  verificationTag,
  writePages,
} from '../../site/pages.mjs'

const dirs: string[] = []
const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'frontstash-site-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('site pages', () => {
  it('lists the five pages in both languages', () => {
    expect(pageList().map((p) => p.path)).toEqual([
      '',
      'xlsx/',
      'import/',
      'storage/',
      'download/',
      'ru/',
      'ru/xlsx/',
      'ru/import/',
      'ru/storage/',
      'ru/download/',
    ])
    expect(pageUrl('ru', 'csv')).toBe('https://nightlightmare.github.io/frontstash/ru/')
  })

  it('has every page in the sitemap with its alternates, and nothing else', () => {
    const xml = sitemap()
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    expect(locs).toEqual(pageList().map((p) => pageUrl(p.lang, p.id)))
    const blocks = xml.split('<url>').slice(1)
    expect(blocks).toHaveLength(10)
    for (const [i, block] of blocks.entries()) {
      const { id } = pageList()[i]!
      expect(block).toContain(`hreflang="en" href="${pageUrl('en', id)}"`)
      expect(block).toContain(`hreflang="ru" href="${pageUrl('ru', id)}"`)
      expect(block).toContain(`hreflang="x-default" href="${pageUrl('en', id)}"`)
    }
  })

  it('accepts only plain verification tokens', () => {
    expect(verificationTag('abc_DEF-123')).toBe(
      '<meta name="google-site-verification" content="abc_DEF-123" />',
    )
    for (const bad of [undefined, '', ' abc', 'a"b', 'a b', '"><script>', 'tök', 42]) {
      expect(verificationTag(bad), `${String(bad)}`).toBe('')
    }
  })

  it('puts the verification tag on the two home pages only', () => {
    const dir = tempDir()
    writePages(dir, { verification: 'token123' })
    for (const { path, id } of pageList()) {
      const html = readFileSync(join(dir, path, 'index.html'), 'utf8')
      expect(html.includes('google-site-verification'), `${path}`).toBe(id === 'csv')
    }
    writePages(dir, { verification: 'bad token' })
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).not.toContain('google-site-verification')
  })

  it('writes the SEO and CSP head of every page', () => {
    for (const entry of pageList()) {
      const html = page(entry)
      expect(html).toContain(`<html lang="${entry.lang}">`)
      expect(html).toContain(`<link rel="canonical" href="${pageUrl(entry.lang, entry.id)}" />`)
      expect(html).toContain(
        `<meta property="og:url" content="${pageUrl(entry.lang, entry.id)}" />`,
      )
      expect(html).toContain(`content="${CSP}"`)
      expect(html.match(/<h1>/g)).toHaveLength(1)
      expect(html).toMatch(/hreflang="x-default"/)
      // Resources (scripts, styles, images, link elements) stay on the site; plain `<a>` links
      // to other sites are navigation, not requests.
      expect(html).not.toMatch(/src="(https?:)?\/\//)
      expect(html).not.toMatch(/<link [^>]*href="(https?:)?\/\/(?!nightlightmare\.github\.io)/)
    }
    expect(page({ lang: 'en', id: 'csv', path: '' }, { dev: true })).not.toContain(
      'Content-Security-Policy',
    )
  })

  it('renders backticks as escaped inline code', () => {
    expect(inline('use `a<b` & go')).toBe('use <code>a&lt;b</code> &amp; go')
  })

  it('maps the home page to the root of each language', () => {
    expect(pagePath('en', 'csv')).toBe('')
    expect(pagePath('en', 'storage')).toBe('storage/')
    expect(pagePath('ru', 'csv')).toBe('ru/')
  })
})
