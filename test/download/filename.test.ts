import { describe, expect, it } from 'vitest'
import { sanitizeFilename } from '../../src/download/filename'

describe('sanitizeFilename', () => {
  it('keeps ordinary names', () => {
    expect(sanitizeFilename('report 2026-01.csv')).toBe('report 2026-01.csv')
  })

  it.each(['<', '>', ':', '"', '/', '\\', '|', '?', '*', '\x00', '\x1F', '\x7F'])(
    'replaces the Windows-forbidden character %j',
    (ch) => {
      expect(sanitizeFilename(`a${ch}b.txt`)).toBe('a_b.txt')
    },
  )

  it('uses a custom replacement and strips forbidden characters from it', () => {
    expect(sanitizeFilename('a/b', { replacement: '-' })).toBe('a-b')
    expect(sanitizeFilename('a/b', { replacement: '' })).toBe('ab')
    expect(sanitizeFilename('a/b', { replacement: '/?' })).toBe('ab')
  })

  it('removes trailing dots and spaces, and surrounding whitespace', () => {
    expect(sanitizeFilename('name. . ')).toBe('name')
    expect(sanitizeFilename('  name.txt  ')).toBe('name.txt')
  })

  it.each(['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'LPT9', 'COM¹'])(
    'escapes the reserved device name %s',
    (name) => {
      expect(sanitizeFilename(name)).toBe(`_${name}`)
      expect(sanitizeFilename(`${name}.txt`)).toBe(`_${name}.txt`)
      expect(sanitizeFilename(`${name}.tar.gz`)).toBe(`_${name}.tar.gz`)
    },
  )

  it('does not treat names that only start like a device name as reserved', () => {
    expect(sanitizeFilename('CONSOLE.txt')).toBe('CONSOLE.txt')
    expect(sanitizeFilename('COM10')).toBe('COM10')
    expect(sanitizeFilename('nul-report.csv')).toBe('nul-report.csv')
  })

  it('falls back to "download" for names that end up empty or are dot names', () => {
    expect(sanitizeFilename('')).toBe('download')
    expect(sanitizeFilename('   ')).toBe('download')
    expect(sanitizeFilename('...')).toBe('download')
    expect(sanitizeFilename('.')).toBe('download')
    expect(sanitizeFilename('..')).toBe('download')
    expect(sanitizeFilename('///', { replacement: '' })).toBe('download')
  })

  it('keeps unicode and normalizes it to NFC', () => {
    expect(sanitizeFilename('Отчёт за май.csv')).toBe('Отчёт за май.csv')
    expect(sanitizeFilename('📊 データ.json')).toBe('📊 データ.json')
    expect(sanitizeFilename('é.txt')).toBe('é.txt')
  })

  describe('length', () => {
    it('limits to 255 characters by default, keeping the extension', () => {
      const out = sanitizeFilename(`${'a'.repeat(300)}.csv`)
      expect(out).toHaveLength(255)
      expect(out.endsWith('a.csv')).toBe(true)
    })

    it('honours maxLength', () => {
      expect(sanitizeFilename('abcdefgh.txt', { maxLength: 8 })).toBe('abcd.txt')
      expect(sanitizeFilename('abcdefgh', { maxLength: 3 })).toBe('abc')
    })

    it('cuts an extension that does not fit like the rest of the name', () => {
      expect(sanitizeFilename('a.verylongextension', { maxLength: 5 })).toBe('a.ver')
    })

    it('never splits a surrogate pair', () => {
      expect(sanitizeFilename('ab😀😀.txt', { maxLength: 8 })).toBe('ab😀.txt')
      expect(sanitizeFilename('ab😀😀.txt', { maxLength: 7 })).toBe('ab.txt')
    })

    it('does not end in a dot or space after cutting', () => {
      expect(sanitizeFilename('abc  def', { maxLength: 5 })).toBe('abc')
    })
  })
})
