// Runs in Vitest's plain Node environment: no window, no document (docs/spec.md §6.5).
import { afterEach, describe, expect, it, vi } from 'vitest'

const modules = {
  '.': () => import('../src/index'),
  './csv': () => import('../src/csv/index'),
  './download': () => import('../src/download/index'),
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('SSR (plain Node, no DOM)', () => {
  it('has no DOM globals', () => {
    expect(typeof window).toBe('undefined')
    expect(typeof document).toBe('undefined')
  })

  it.each(Object.entries(modules))('imports %s without throwing', async (_, load) => {
    vi.resetModules()
    await expect(load()).resolves.toBeTypeOf('object')
  })

  it('builds CSV on the server', async () => {
    const { toCSV } = await import('../src/csv/index')
    expect(toCSV([{ a: 1 }], { locale: 'en-US', bom: false })).toBe('a\r\n1')
  })

  it('turns every download* into a no-op with a dev warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const createObjectURL = vi.spyOn(URL, 'createObjectURL')
    const { downloadCSV, downloadFile, downloadJSON, downloadURL } =
      await import('../src/download/index')
    expect(downloadFile('x', 'a.txt')).toBeUndefined()
    expect(downloadJSON({ a: 1 }, 'a.json')).toBeUndefined()
    expect(downloadCSV([{ a: 1 }], 'a.csv')).toBeUndefined()
    expect(downloadURL('/a', 'a')).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(4)
    expect(warn).toHaveBeenCalledWith('[frontstash] download skipped: no DOM')
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('stays silent in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { downloadFile } = await import('../src/download/index')
    downloadFile('x', 'a.txt')
    expect(warn).not.toHaveBeenCalled()
  })
})
