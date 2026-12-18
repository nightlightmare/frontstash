import { describe, expect, it } from 'vitest'
import { LANGS, MORE, PAGES, STRINGS } from '../../site/i18n.mjs'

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

describe('site i18n', () => {
  it('has English and Russian', () => {
    expect(LANGS).toEqual(['en', 'ru'])
    expect(new Set(Object.keys(STRINGS))).toEqual(new Set(LANGS))
  })

  it('has the same keys in every language', () => {
    const [first, ...rest] = LANGS.map((lang) => new Set(leaves(STRINGS[lang]).keys()))
    for (const keys of rest) expect(keys).toEqual(first)
  })

  it('has no empty strings', () => {
    for (const lang of LANGS) {
      for (const [path, value] of leaves(STRINGS[lang])) {
        expect(typeof value, `${lang}.${path}`).toBe('string')
        expect((value as string).trim(), `${lang}.${path}`).not.toBe('')
      }
    }
  })

  it('has every per-page string for every page and a footer line for every package', () => {
    for (const lang of LANGS) {
      const t = STRINGS[lang] as Record<string, Record<string, unknown>>
      for (const group of ['nav', 'title', 'h1', 'description', 'intro', 'demo']) {
        expect(new Set(Object.keys(t[group] ?? {})), `${lang}.${group}`).toEqual(new Set(PAGES))
      }
      expect(new Set(Object.keys(t.more ?? {}))).toEqual(new Set(MORE))
    }
  })

  it('keeps descriptions within 160 characters and titles unique', () => {
    const titles = new Set<unknown>()
    const h1s = new Set<unknown>()
    for (const lang of LANGS) {
      const t = STRINGS[lang] as Record<string, Record<string, string>>
      for (const id of PAGES) {
        expect(t.description?.[id]?.length, `${lang}.description.${id}`).toBeLessThanOrEqual(160)
        titles.add(t.title?.[id])
        h1s.add(t.h1?.[id])
      }
    }
    expect(titles.size).toBe(LANGS.length * PAGES.length)
    expect(h1s.size).toBe(LANGS.length * PAGES.length)
  })
})
