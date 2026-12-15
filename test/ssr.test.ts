// Runs in Vitest's plain Node environment: no window, no document (docs/spec.md §6.5).
import { afterEach, describe, expect, it, vi } from 'vitest'

const modules = {
  '.': () => import('../src/index'),
  './storage': () => import('../src/storage/index'),
  './csv': () => import('../src/csv/index'),
  './download': () => import('../src/download/index'),
  './xlsx': () => import('../src/xlsx/index'),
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

  it('parses windows-1251 CSV on the server', async () => {
    const { parseCSV } = await import('../src/csv/index')
    expect(parseCSV(Uint8Array.of(0xc0, 0x3b, 0xe0))).toMatchObject({
      headers: ['А', 'а'],
      delimiter: ';',
      encoding: 'windows-1251',
    })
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

  it('resolves copyToClipboard to false with a dev warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { copyToClipboard } = await import('../src/download/index')
    await expect(copyToClipboard('x')).resolves.toBe(false)
    await expect(copyToClipboard(new Blob(['x']))).resolves.toBe(false)
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith('[frontstash] clipboard skipped: no DOM')
  })

  it('builds a ZIP with toZip and makes downloadZip a no-op', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const createObjectURL = vi.spyOn(URL, 'createObjectURL')
    const { downloadZip, toZip } = await import('../src/download/index')
    const zip = await toZip([{ name: 'a.txt', data: 'a'.repeat(100) }])
    expect(zip.type).toBe('application/zip')
    expect(new Uint8Array(await zip.slice(0, 4).arrayBuffer())).toEqual(
      new Uint8Array([0x50, 0x4b, 3, 4]),
    )
    const stream = vi.fn<() => Iterator<never>>()
    const files = { [Symbol.iterator]: stream }
    await expect(downloadZip(files, 'a.zip')).resolves.toBeUndefined()
    expect(stream).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('[frontstash] download skipped: no DOM')
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('builds XLSX with toXLSX and makes downloadXLSX a no-op', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const createObjectURL = vi.spyOn(URL, 'createObjectURL')
    const { downloadXLSX, toXLSX } = await import('../src/xlsx/index')
    const xlsx = await toXLSX([{ a: 1, at: new Date(0) }], { timeZone: 'UTC' })
    expect(xlsx.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(new Uint8Array(await xlsx.slice(0, 4).arrayBuffer())).toEqual(
      new Uint8Array([0x50, 0x4b, 3, 4]),
    )
    const stream = vi.fn<() => Iterator<never>>()
    await expect(downloadXLSX({ [Symbol.iterator]: stream }, 'a.xlsx')).resolves.toBeUndefined()
    expect(stream).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('[frontstash] download skipped: no DOM')
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('does not re-export frontstash/xlsx from the root', async () => {
    const root = await import('../src/index')
    expect(root).not.toHaveProperty('toXLSX')
    expect(root).not.toHaveProperty('downloadXLSX')
  })

  it('makes saveStream resolve "unsupported" with a dev warning and cancel the stream', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const createObjectURL = vi.spyOn(URL, 'createObjectURL')
    const { saveStream } = await import('../src/download/index')
    const cancel = vi.fn<(reason: unknown) => void>()
    const stream = new ReadableStream<string>({ cancel })
    await expect(saveStream(stream, 'a.csv', { mime: 'text/csv' })).resolves.toBe('unsupported')
    expect(cancel).toHaveBeenCalledWith(expect.any(TypeError))
    expect(warn).toHaveBeenCalledWith('[frontstash] download skipped: no DOM')
    expect(createObjectURL).not.toHaveBeenCalled()
    const reason = new Error('stop')
    await expect(
      saveStream(new ReadableStream(), 'a.csv', { signal: AbortSignal.abort(reason) }),
    ).rejects.toBe(reason)
  })

  it('runs createStore in memory and reports storage as unavailable', async () => {
    const { createStore, isStorageAvailable } = await import('../src/storage/index')
    expect(isStorageAvailable('local')).toBe(false)
    expect(isStorageAvailable('session')).toBe(false)
    const codes: string[] = []
    const store = createStore<{ theme: string }>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    expect(store.set('theme', 'dark', { ttl: '1h' })).toBe(true)
    expect(store.get('theme')).toBe('dark')
    expect(store.keys()).toEqual(['theme'])
    expect(store.backend).toBe('memory')
    expect(codes).toEqual(['unavailable'])
  })

  it('subscribes without a window (local bus only)', async () => {
    const { createStore } = await import('../src/storage/index')
    const store = createStore<{ at: Date }>({ namespace: 'app', version: 2, migrate: () => ({}) })
    const seen: unknown[] = []
    const off = store.subscribe('at', (value, source) => seen.push(value, source))
    store.set('at', new Date(0))
    off()
    store.remove('at')
    expect(seen).toEqual([new Date(0), 'local'])
  })

  it('touches no IndexedDB, BroadcastChannel or navigator at import', async () => {
    const touched: string[] = []
    const saved = ['indexedDB', 'BroadcastChannel', 'navigator'].map((name) => {
      const own = Object.getOwnPropertyDescriptor(globalThis, name)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          touched.push(name)
          return own?.get ? own.get.call(globalThis) : own?.value
        },
      })
      return [name, own] as const
    })
    try {
      vi.resetModules()
      const { createAsyncStore } = await import('../src/storage/index')
      createAsyncStore({ namespace: 'app' })
    } finally {
      for (const [name, own] of saved) {
        if (own) Object.defineProperty(globalThis, name, own)
        else delete (globalThis as Record<string, unknown>)[name]
      }
    }
    expect(touched).toEqual([])
  })

  it('runs createAsyncStore in memory and reports IndexedDB as unavailable', async () => {
    const { createAsyncStore } = await import('../src/storage/index')
    const codes: string[] = []
    const store = createAsyncStore<{ theme: string; at: Date }>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    const seen: unknown[] = []
    const off = store.subscribe('at', (value, source) => seen.push(value, source))
    expect(await store.set('theme', 'dark', { ttl: '1h' })).toBe(true)
    expect(await store.update('at', () => new Date(0))).toBe(true)
    expect(await store.get('theme')).toBe('dark')
    expect(new Set(await store.keys())).toEqual(new Set(['at', 'theme']))
    expect(await store.backend).toBe('memory')
    expect(codes).toEqual(['unavailable'])
    await vi.waitFor(() => expect(seen).toEqual([new Date(0), 'local']))
    off()
  })

  it('reads a Cookie header with cookieStorage and cannot write', async () => {
    const { cookieStorage, createStore } = await import('../src/storage/index')
    const codes: string[] = []
    const store = createStore<{ theme: string }>({
      namespace: 'app',
      backend: cookieStorage({
        cookie: 'x=1; app%3Atheme=%7B%22v%22%3A1%2C%22d%22%3A%22dark%22%7D',
      }),
      onError: (e) => codes.push(e.code),
    })
    expect(store.get('theme')).toBe('dark')
    expect(store.keys()).toEqual(['theme'])
    expect(store.set('theme', 'light')).toBe(false)
    store.remove('theme')
    expect(store.get('theme')).toBe('dark')
    expect(codes).toEqual(['unavailable'])
  })

  it('treats cookieStorage() without a document as an empty snapshot', async () => {
    const { cookieStorage } = await import('../src/storage/index')
    const s = cookieStorage()
    expect([s.length, s.key(0), s.getItem('a')]).toEqual([0, null, null])
    expect(() => s.setItem('a', '1')).toThrow(TypeError)
    expect(() => s.removeItem('a')).not.toThrow()
  })

  it("drops writes with fallback: 'none'", async () => {
    const { createStore } = await import('../src/storage/index')
    const store = createStore<{ theme: string }>({ namespace: 'app', fallback: 'none' })
    expect(store.set('theme', 'dark')).toBe(false)
    expect(store.get('theme', 'light')).toBe('light')
    expect(store.backend).toBe('local')
  })

  it('stays silent in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { downloadFile } = await import('../src/download/index')
    downloadFile('x', 'a.txt')
    expect(warn).not.toHaveBeenCalled()
  })
})
