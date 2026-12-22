// The demo sections' strings and markup (site/demos/*.mjs).
import { describe, expect, it } from 'vitest'
import { STRINGS as CSV } from '../../site/demos/csv.mjs'
import { STRINGS as IMPORT } from '../../site/demos/import.mjs'
import { STRINGS as XLSX } from '../../site/demos/xlsx.mjs'
import { jsonBlock, rich } from '../../site/html.mjs'
import { LANGS, STRINGS } from '../../site/i18n.mjs'
import { page } from '../../site/pages.mjs'

/** Every leaf of a strings object as `path → value`. */
function leaves(value: unknown, path = ''): Map<string, unknown> {
  const out = new Map<string, unknown>()
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      for (const [p, v] of leaves(child, path ? `${path}.${key}` : key)) out.set(p, v)
    }
  } else {
    out.set(path, value)
  }
  return out
}

describe('site demo strings', () => {
  for (const [name, strings] of Object.entries({ csv: CSV, xlsx: XLSX, import: IMPORT })) {
    it(`${name}: same keys in every language, no empty strings`, () => {
      expect(new Set(Object.keys(strings))).toEqual(new Set(LANGS))
      const [first, ...rest] = LANGS.map((lang) => leaves(strings[lang]))
      for (const other of rest) expect(new Set(other.keys())).toEqual(new Set(first!.keys()))
      for (const lang of LANGS) {
        for (const [path, value] of leaves(strings[lang])) {
          expect(typeof value, `${lang}.${path}`).toBe('string')
          expect((value as string).trim(), `${lang}.${path}`).not.toBe('')
        }
      }
    })
  }
})

describe('site html helpers', () => {
  it('renders links and code, escaping the rest', () => {
    expect(rich('see [the `docs`](https://x.test/a?b=1&c=2) <now>')).toBe(
      'see <a href="https://x.test/a?b=1&amp;c=2">the <code>docs</code></a> &lt;now&gt;',
    )
  })

  it('writes JSON blocks that cannot close their element', () => {
    const block = jsonBlock('s', { a: '</script><b>' })
    expect(block).toBe(
      '<script type="application/json" id="s">{"a":"\\u003c/script>\\u003cb>"}</script>',
    )
    expect(JSON.parse(block.slice(block.indexOf('>') + 1, -'</script>'.length))).toEqual({
      a: '</script><b>',
    })
  })
})

describe('site: the CSV page', () => {
  it.each([
    ['en', 'en-US', '/frontstash/import/'],
    ['ru', 'ru-RU', '/frontstash/ru/import/'],
  ])(
    '%s: locale select, both buttons, a live preview and the links',
    (lang, locale, importPage) => {
      const html = page({ lang, id: 'csv', path: lang === 'en' ? '' : 'ru/' })
      expect(html).toContain(`<option value="${locale}" selected>`)
      expect(html.match(/<option /g)).toHaveLength(3)
      expect(html).toContain('id="download-naive"')
      expect(html).toContain('id="download-frontstash"')
      expect(html).toMatch(/<div id="preview" aria-live="polite"/)
      expect(html).toContain('docs/adr/0014-excel-compatibility-check.md')
      expect(html).toContain('href="https://owasp.org/www-community/attacks/CSV_Injection"')
      expect(html).toContain(`href="${importPage}"`)
      expect(html).toContain('<script type="application/json" id="csv-strings">')
      expect(html).not.toContain(String(STRINGS[lang]!.demoSoon))
    },
  )
})

describe('site: the Import page', () => {
  it.each(['en', 'ru'])(
    '%s: a labelled file input in a drop zone, samples, a live result',
    (lang) => {
      const html = page({ lang, id: 'import', path: lang === 'en' ? 'import/' : 'ru/import/' })
      expect(html).toContain('<label for="csv-file">')
      expect(html).toContain('<input type="file" id="csv-file" accept=".csv,.txt,text/csv"')
      expect(html).toMatch(/<div class="dropzone" id="dropzone">\s*<p><label for="csv-file">/)
      for (const id of ['sample-1c', 'try-1c', 'sample-excel', 'try-excel'])
        expect(html).toContain(`id="${id}"`)
      expect(html).toMatch(/<div id="result" aria-live="polite"/)
      expect(html).toContain(
        'https://github.com/nightlightmare/frontstash#import-csv-from-excel-and-1c',
      )
      expect(html).toContain('<script type="application/json" id="import-strings">')
      expect(html).not.toContain(String(STRINGS[lang]!.demoSoon))
    },
  )
})
