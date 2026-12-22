// The XLSX page (docs/design/promo.md Q13): the bundle size comes from package.json, the sheet
// name shown matches the one the library writes.
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { toXLSX } from '../../src/xlsx'
import { STRINGS as XLSX_STRINGS } from '../../site/demos/xlsx.mjs'
import { page, readPackage, sizeLimit, TO_XLSX_ENTRY } from '../../site/pages.mjs'
import { xlsxColumns } from '../../site/src/columns'
import { orders } from '../../site/src/data'
import { sheetName } from '../../site/src/sheet'
import { unzip } from '../unzip'

const xlsxPage = (lang: 'en' | 'ru', pkg?: unknown): string =>
  page({ lang, id: 'xlsx', path: lang === 'en' ? 'xlsx/' : 'ru/xlsx/' }, pkg ? { pkg } : {})

/** The sheet name in a workbook written by the library. */
async function writtenName(name: string): Promise<string> {
  const entries = await unzip(await toXLSX([{ a: 1 }], { sheetName: name, compress: false }))
  const workbook = entries.find((e) => e.name === 'xl/workbook.xml')!.data.toString('utf8')
  const raw = /<sheet name="([^"]*)"/.exec(workbook)![1]!
  return raw
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
}

describe('site: the XLSX bundle size', () => {
  it('reads the limit of the matching size-limit entry', () => {
    const pkg = { 'size-limit': [{ name: 'x' }, { name: TO_XLSX_ENTRY, limit: '9.9 kB' }] }
    expect(sizeLimit(pkg, TO_XLSX_ENTRY)).toBe('9.9 kB')
  })

  it('fails when the entry or its limit is missing', () => {
    for (const pkg of [{}, { 'size-limit': [] }, { 'size-limit': [{ name: TO_XLSX_ENTRY }] }]) {
      expect(() => sizeLimit(pkg, TO_XLSX_ENTRY)).toThrow(/no size-limit entry/)
    }
  })

  it.each(['en', 'ru'] as const)('%s: the page shows the budget from package.json', (lang) => {
    const limit = sizeLimit(readPackage(), TO_XLSX_ENTRY)
    expect(limit).toMatch(/^\d+(\.\d+)? kB$/)
    expect(xlsxPage(lang)).toContain(`<strong>${limit}</strong>`)
    const pkg = { 'size-limit': [{ name: TO_XLSX_ENTRY, limit: '1.23 kB' }] }
    expect(xlsxPage(lang, pkg)).toContain('<strong>1.23 kB</strong>')
  })

  it('fails to build a page when the entry is missing', () => {
    expect(() => xlsxPage('en', { 'size-limit': [] })).toThrow(/frontstash\/xlsx \{ toXLSX \}/)
  })

  it.each(['en', 'ru'] as const)('%s: has the input, the button and the strings', (lang) => {
    const html = xlsxPage(lang)
    expect(html).toContain('<input id="sheet-name" type="text"')
    expect(html).toContain('<label for="sheet-name">')
    expect(html).toContain('id="download-xlsx"')
    expect(html).toContain('<script type="application/json" id="xlsx-strings">')
    expect(html).toContain('docs/adr/0022-xlsx-subpath-and-zip-writer.md')
    expect(XLSX_STRINGS[lang]).toBeDefined()
  })
})

describe('site: the sheet name', () => {
  it('replaces the forbidden characters and cuts to 31 characters', () => {
    expect(sheetName('Orders 03/2025')).toBe('Orders 03_2025')
    expect(sheetName('a[b]c:d*e?f/g\\h')).toBe('a_b_c_d_e_f_g_h')
    expect(sheetName("'quoted'")).toBe('_quoted_')
    expect(sheetName('x'.repeat(40))).toHaveLength(31)
    expect(sheetName('')).toBe('Sheet1')
    expect(sheetName('\u0001')).toBe('Sheet1')
  })

  it('matches the name the library writes', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.string({ maxLength: 40 }),
          fc.string({ unit: fc.constantFrom(...'ab []:*?/\\\'&<>"\r\u0001'), maxLength: 40 }),
        ),
        async (name) => {
          expect(sheetName(name)).toBe(await writtenName(name))
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('site: the XLSX columns', () => {
  it('type the total, the date and the date with time', () => {
    expect(xlsxColumns.map((c) => c.type)).toEqual([
      undefined,
      undefined,
      'number',
      'date',
      'datetime',
      undefined,
    ])
    expect(new Set(xlsxColumns.map((c) => c.key))).toEqual(new Set(Object.keys(orders[0]!)))
  })
})
