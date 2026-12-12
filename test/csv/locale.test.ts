import { afterEach, describe, expect, it, vi } from 'vitest'
import { decimalSeparatorFor, defaultLocale, resolveDelimiter } from '../../src/csv/locale'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('decimalSeparatorFor', () => {
  it.each([
    ['ru-RU', ','],
    ['de-DE', ','],
    ['fr-FR', ','],
    ['en-US', '.'],
    ['en-GB', '.'],
    ['de-CH', '.'],
  ])('%s uses %j', (locale, sep) => {
    expect(decimalSeparatorFor(locale)).toBe(sep)
  })

  it('falls back to "." for an invalid locale tag', () => {
    expect(decimalSeparatorFor('not a locale!')).toBe('.')
  })
})

describe('resolveDelimiter', () => {
  it.each([
    ['ru-RU', ';'],
    ['de-DE', ';'],
    ['en-US', ','],
    ['en-GB', ','],
  ])("'auto' for %s is %j", (locale, delimiter) => {
    expect(resolveDelimiter('auto', locale)).toBe(delimiter)
  })

  it('keeps an explicit delimiter regardless of the locale', () => {
    expect(resolveDelimiter(',', 'ru-RU')).toBe(',')
    expect(resolveDelimiter(';', 'en-US')).toBe(';')
    expect(resolveDelimiter('\t', 'de-DE')).toBe('\t')
  })
})

describe('defaultLocale', () => {
  it('uses navigator.language when present', () => {
    vi.stubGlobal('navigator', { language: 'de-DE' })
    expect(defaultLocale()).toBe('de-DE')
  })

  it("falls back to 'en' without navigator or language", () => {
    vi.stubGlobal('navigator', undefined)
    expect(defaultLocale()).toBe('en')
    vi.stubGlobal('navigator', {})
    expect(defaultLocale()).toBe('en')
  })
})
