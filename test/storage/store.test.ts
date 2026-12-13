// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { StashError } from '../../src/shared/errors'
import { MemoryStorage } from '../../src/storage/memory'
import { createStore } from '../../src/storage/store'
import type { Store, StorageLike } from '../../src/storage/types'

type Schema = {
  theme: 'light' | 'dark'
  draft: { title: string; body: string }
  recent: string[]
  count: number
}

const NOW = Date.UTC(2026, 0, 1)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

function errors() {
  const seen: StashError[] = []
  return { seen, onError: (err: StashError) => void seen.push(err) }
}

describe('createStore: basics', () => {
  it('sets, gets, checks and removes values under "namespace:key"', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    expect(store.backend).toBe('local')
    expect(store.get('theme')).toBeUndefined()
    expect(store.has('theme')).toBe(false)

    expect(store.set('theme', 'dark')).toBe(true)
    expect(localStorage.getItem('app:theme')).toBe('{"v":1,"d":"dark"}')
    expect(store.get('theme')).toBe('dark')
    expect(store.has('theme')).toBe(true)

    store.remove('theme')
    expect(localStorage.getItem('app:theme')).toBeNull()
    expect(store.has('theme')).toBe(false)
  })

  it('round-trips JSON values', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('draft', { title: 'Привет', body: 'a "b"\nc' })
    store.set('recent', ['x', 'y'])
    store.set('count', 0)
    expect(store.get('draft')).toEqual({ title: 'Привет', body: 'a "b"\nc' })
    expect(store.get('recent')).toEqual(['x', 'y'])
    expect(store.get('count')).toBe(0)
  })

  it('returns the fallback only when there is no value', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    expect(store.get('theme', 'light')).toBe('light')
    store.set('theme', 'dark')
    expect(store.get('theme', 'light')).toBe('dark')
    store.set('count', 0)
    expect(store.get('count', 5)).toBe(0)
  })

  it('treats set(key, undefined) as remove', () => {
    const store = createStore<{ a: number | undefined }>({ namespace: 'app' })
    store.set('a', 1)
    expect(store.set('a', undefined)).toBe(true)
    expect(localStorage.getItem('app:a')).toBeNull()
  })

  it('lists only the live keys of its own namespace', () => {
    localStorage.setItem('other:theme', '{"v":1,"d":"x"}')
    localStorage.setItem('appx', '{"v":1,"d":"x"}')
    localStorage.setItem('app:broken', 'not json')
    const store = createStore<Schema & { 'a:b': number }>({ namespace: 'app' })
    store.set('theme', 'dark')
    store.set('a:b', 1)
    store.set('count', 1, { ttl: 1000 })
    vi.setSystemTime(NOW + 1000)
    expect(store.keys()).toEqual(['theme', 'a:b'])
  })

  it('clear() removes every key of this namespace and nothing else', () => {
    localStorage.setItem('other:theme', '1')
    localStorage.setItem('app', '1')
    localStorage.setItem('appx:a', '1')
    localStorage.setItem('plain', '1')
    localStorage.setItem('app:broken', 'not json')
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark')
    store.set('count', 1)
    store.clear()
    expect(store.keys()).toEqual([])
    expect(localStorage.getItem('app:broken')).toBeNull()
    expect(Object.keys({ ...localStorage })).toEqual(['other:theme', 'app', 'appx:a', 'plain'])
  })

  it('keeps namespaces apart', () => {
    const a = createStore<Schema>({ namespace: 'a' })
    const b = createStore<Schema>({ namespace: 'b' })
    a.set('theme', 'dark')
    expect(b.get('theme')).toBeUndefined()
    b.clear()
    expect(a.get('theme')).toBe('dark')
  })

  it.each(['', 'a:b'])('rejects the namespace %j', (namespace) => {
    expect(() => createStore({ namespace })).toThrow(TypeError)
  })
})

describe('createStore: backends', () => {
  it("uses sessionStorage for 'session'", () => {
    const store = createStore<Schema>({ namespace: 'app', backend: 'session' })
    store.set('theme', 'dark')
    expect(store.backend).toBe('session')
    expect(sessionStorage.getItem('app:theme')).toBe('{"v":1,"d":"dark"}')
    expect(localStorage.length).toBe(0)
  })

  it("keeps 'memory' stores private and off Web Storage", () => {
    const a = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    const b = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    a.set('theme', 'dark')
    expect(a.backend).toBe('memory')
    expect(a.get('theme')).toBe('dark')
    expect(b.get('theme')).toBeUndefined()
    expect(localStorage.length).toBe(0)
  })

  it("reports a StorageLike backend as 'custom'", () => {
    const custom: StorageLike = new MemoryStorage()
    const store = createStore<Schema>({ namespace: 'app', backend: custom })
    store.set('theme', 'dark')
    expect(store.backend).toBe('custom')
    expect(custom.getItem('app:theme')).toBe('{"v":1,"d":"dark"}')
  })

  it('touches no storage until the first call', () => {
    const get = vi.spyOn(window, 'localStorage', 'get')
    const store = createStore<Schema>({ namespace: 'app' })
    expect(get).not.toHaveBeenCalled()
    store.get('theme')
    expect(get).toHaveBeenCalled()
  })
})

describe('createStore: TTL', () => {
  it('stores the expiry time and expires the entry', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark', { ttl: 1000 })
    expect(localStorage.getItem('app:theme')).toBe(`{"v":1,"e":${NOW + 1000},"d":"dark"}`)
    vi.setSystemTime(NOW + 999)
    expect(store.get('theme')).toBe('dark')
    vi.setSystemTime(NOW + 1000)
    expect(store.has('theme')).toBe(false)
    expect(store.get('theme', 'light')).toBe('light')
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it('removes the expired entry on get', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark', { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    expect(store.get('theme')).toBeUndefined()
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it.each([
    ['15m', 15 * 60_000],
    ['7d', 7 * 86_400_000],
  ] as const)('accepts the string TTL %s', (ttl, ms) => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark', { ttl })
    vi.setSystemTime(NOW + ms - 1)
    expect(store.get('theme')).toBe('dark')
    vi.setSystemTime(NOW + ms)
    expect(store.get('theme')).toBeUndefined()
  })

  it('throws a TypeError for an invalid TTL', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    expect(() => store.set('theme', 'dark', { ttl: -5 })).toThrow(TypeError)
    expect(() => store.set('theme', 'dark', { ttl: '5w' as never })).toThrow(TypeError)
  })

  it('purgeExpired() removes expired entries of this namespace and returns their number', () => {
    localStorage.setItem('other:x', `{"v":1,"e":${NOW - 1},"d":1}`)
    localStorage.setItem('app:broken', 'not json')
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark', { ttl: 10 })
    store.set('count', 1, { ttl: 20 })
    store.set('recent', [], { ttl: 30 })
    store.set('draft', { title: '', body: '' })
    vi.setSystemTime(NOW + 20)
    expect(store.purgeExpired()).toBe(2)
    expect(store.keys()).toEqual(['recent', 'draft'])
    expect(localStorage.getItem('other:x')).not.toBeNull()
    expect(localStorage.getItem('app:broken')).toBe('not json')
    expect(store.purgeExpired()).toBe(0)
  })
})

describe('createStore: update', () => {
  it('passes the previous value and stores the result', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const fn = vi.fn<(prev: number | undefined) => number>((prev) => (prev ?? 0) + 1)
    expect(store.update('count', fn)).toBe(true)
    expect(store.update('count', fn)).toBe(true)
    expect(fn.mock.calls).toEqual([[undefined], [1]])
    expect(store.get('count')).toBe(2)
  })

  it('keeps the remaining TTL unless a new one is given', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('count', 1, { ttl: 1000 })
    vi.setSystemTime(NOW + 400)
    store.update('count', (n) => n! + 1)
    vi.setSystemTime(NOW + 1000)
    expect(store.get('count')).toBeUndefined()

    store.set('count', 1, { ttl: 1000 })
    store.update('count', (n) => n! + 1, { ttl: '1h' })
    vi.setSystemTime(NOW + 1000 + 3_599_999)
    expect(store.get('count')).toBe(2)
  })

  it('starts from undefined when the entry has expired', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('count', 5, { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    store.update('count', (n) => (n ?? 0) + 1)
    expect(store.get('count')).toBe(1)
    expect(localStorage.getItem('app:count')).toBe('{"v":1,"d":1}')
  })
})

describe('createStore: corrupt data', () => {
  it.each([
    ['invalid JSON', '{"v":1,'],
    ['a value without the envelope', '"dark"'],
    ['a foreign object', '{"theme":"dark"}'],
    ['null', 'null'],
  ])('%s → onError(corrupt), get returns the fallback', (_, raw) => {
    localStorage.setItem('app:theme', raw)
    const { seen, onError } = errors()
    const store = createStore<Schema>({ namespace: 'app', onError })
    expect(store.get('theme', 'light')).toBe('light')
    expect(store.get('theme')).toBeUndefined()
    expect(store.has('theme')).toBe(false)
    expect(seen).toHaveLength(3)
    expect(seen[0]).toBeInstanceOf(StashError)
    expect(seen[0]!.code).toBe('corrupt')
    expect(seen[0]!.message).toContain('app:theme')
    // The raw data is left alone; the next set overwrites it.
    expect(localStorage.getItem('app:theme')).toBe(raw)
    store.set('theme', 'dark')
    expect(store.get('theme')).toBe('dark')
  })

  it('does not throw without onError', () => {
    localStorage.setItem('app:theme', '{')
    const store = createStore<Schema>({ namespace: 'app' })
    expect(store.get('theme', 'light')).toBe('light')
  })

  it('treats a throwing deserialize as corrupt data', () => {
    const { seen, onError } = errors()
    const store = createStore<Schema>({
      namespace: 'app',
      onError,
      deserialize: () => {
        throw new Error('bad')
      },
    })
    store.set('theme', 'dark')
    expect(store.get('theme')).toBeUndefined()
    expect(seen.map((e) => e.code)).toEqual(['corrupt'])
    expect((seen[0]!.cause as Error).message).toBe('bad')
  })
})

describe('createStore: serialize / deserialize', () => {
  it('default: Date, Map, Set, BigInt and undefined survive set → get', () => {
    type Rich = { v: { at: Date; m: Map<string, Set<bigint>>; u: undefined } }
    const store = createStore<Rich>({ namespace: 'app' })
    const value = { at: new Date(NOW), m: new Map([['a', new Set([1n, 2n])]]), u: undefined }
    expect(store.set('v', value)).toBe(true)
    expect(store.get('v')).toStrictEqual(value)
    expect(createStore<Rich>({ namespace: 'app' }).get('v')).toStrictEqual(value)
  })

  it('default: reads data written by v0.2 (plain JSON)', () => {
    localStorage.setItem('app:draft', '{"v":1,"d":{"title":"a","body":"b"}}')
    expect(createStore<Schema>({ namespace: 'app' }).get('draft')).toEqual({
      title: 'a',
      body: 'b',
    })
  })

  it('apply to the whole envelope', () => {
    const serialize = vi.fn<(v: unknown) => string>((v) => `#${JSON.stringify(v)}`)
    const deserialize = vi.fn<(s: string) => unknown>((s) => JSON.parse(s.slice(1)))
    const store = createStore<Schema>({ namespace: 'app', serialize, deserialize })
    store.set('theme', 'dark', { ttl: 5 })
    expect(serialize).toHaveBeenCalledWith({ v: 1, e: NOW + 5, d: 'dark' })
    expect(localStorage.getItem('app:theme')).toBe(`#{"v":1,"e":${NOW + 5},"d":"dark"}`)
    expect(store.get('theme')).toBe('dark')
  })
})

/** A fresh module instance, so the cached availability probe runs again. */
async function freshCreateStore() {
  vi.resetModules()
  return (await import('../../src/storage/store')).createStore
}

function blockLocalStorage() {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  })
}

describe('createStore: unavailable storage', () => {
  it('falls back to memory by default and reports it once', async () => {
    blockLocalStorage()
    const create = await freshCreateStore()
    const { seen, onError } = errors()
    const store = create<Schema>({ namespace: 'app', onError })
    expect(store.set('theme', 'dark')).toBe(true)
    expect(store.get('theme')).toBe('dark')
    expect(store.backend).toBe('memory')
    expect(seen.map((e) => e.code)).toEqual(['unavailable'])
  })

  it("with fallback: 'none' drops writes and reports each of them", async () => {
    blockLocalStorage()
    const create = await freshCreateStore()
    const { seen, onError } = errors()
    const store = create<Schema>({ namespace: 'app', fallback: 'none', onError })
    expect(store.backend).toBe('local')
    expect(store.set('theme', 'dark')).toBe(false)
    expect(store.update('count', () => 1)).toBe(false)
    expect(store.get('theme', 'light')).toBe('light')
    expect(store.has('theme')).toBe(false)
    expect(store.keys()).toEqual([])
    expect(store.purgeExpired()).toBe(0)
    expect(() => {
      store.remove('theme')
      store.clear()
    }).not.toThrow()
    expect(seen.map((e) => e.code)).toEqual(['unavailable', 'unavailable', 'unavailable'])
  })

  it('survives a backend whose reads throw', () => {
    const broken: StorageLike = {
      getItem() {
        throw new Error('gone')
      },
      setItem() {},
      removeItem() {},
      key: () => null,
      length: 0,
    }
    const { seen, onError } = errors()
    const store = createStore<Schema>({ namespace: 'app', backend: broken, onError })
    expect(store.get('theme', 'light')).toBe('light')
    expect(seen.map((e) => e.code)).toEqual(['unavailable'])
  })

  it('reports a non-quota write error as unavailable', () => {
    const backend = new MemoryStorage()
    vi.spyOn(backend, 'setItem').mockImplementation(() => {
      throw new DOMException('nope', 'SecurityError')
    })
    const { seen, onError } = errors()
    const store = createStore<Schema>({ namespace: 'app', backend, onError })
    expect(store.set('theme', 'dark')).toBe(false)
    expect(seen.map((e) => e.code)).toEqual(['unavailable'])
  })
})

describe('types', () => {
  it('follows the schema', () => {
    const store = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    expectTypeOf(createStore<Schema>).returns.toEqualTypeOf<Store<Schema>>()
    expectTypeOf(store.get('theme')).toEqualTypeOf<'light' | 'dark' | undefined>()
    expectTypeOf(store.get('theme', 'light')).toEqualTypeOf<'light' | 'dark'>()
    expectTypeOf(store.keys()).toEqualTypeOf<(keyof Schema)[]>()
    expectTypeOf(store.backend).toEqualTypeOf<'local' | 'session' | 'memory' | 'custom'>()
    expectTypeOf(store.set).returns.toEqualTypeOf<boolean>()
    expectTypeOf(store.purgeExpired).returns.toEqualTypeOf<number>()
    // Type-level only: never called.
    const typeOnly = () => {
      store.set('draft', { title: 'a', body: 'b' }, { ttl: '7d' })
      store.update('count', (n) => (n ?? 0) + 1, { ttl: '1.5h' })
      store.set('count', 1, { ttl: 60_000 })
      // @ts-expect-error unknown key
      store.get('nope')
      // @ts-expect-error wrong value type
      store.set('theme', 'blue')
      // @ts-expect-error unsupported TTL unit
      store.set('count', 1, { ttl: '1w' })
      // @ts-expect-error the namespace is required
      createStore<Schema>({})
    }
    expectTypeOf(typeOnly).toBeFunction()
  })
})
