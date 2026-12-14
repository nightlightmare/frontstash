// The `createStore` suite ported to `createAsyncStore` over fake-indexeddb (docs/spec.md §6.1).
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import type { AsyncStore } from '../../src/storage/types'
import { allKeys, errors, fakeIndexedDB, freshCreateAsyncStore, putRaw, raw } from './idb-env'

type Schema = {
  theme: 'light' | 'dark'
  draft: { title: string; body: string }
  recent: string[]
  count: number
}

const NOW = Date.UTC(2026, 0, 1)

let createAsyncStore: typeof Create
beforeEach(async () => {
  fakeIndexedDB()
  createAsyncStore = await freshCreateAsyncStore()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('createAsyncStore: basics', () => {
  it('sets, gets, checks and removes values under "namespace:key"', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    expect(await store.backend).toBe('indexeddb')
    expect(await store.get('theme')).toBeUndefined()
    expect(await store.has('theme')).toBe(false)

    expect(await store.set('theme', 'dark')).toBe(true)
    expect(await raw('app:theme')).toEqual({ v: 1, d: 'dark' })
    expect(await store.get('theme')).toBe('dark')
    expect(await store.has('theme')).toBe(true)

    await store.remove('theme')
    expect(await raw('app:theme')).toBeUndefined()
    expect(await store.has('theme')).toBe(false)
  })

  it('round-trips plain values', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('draft', { title: 'Привет', body: 'a "b"\nc' })
    await store.set('recent', ['x', 'y'])
    await store.set('count', 0)
    expect(await store.get('draft')).toEqual({ title: 'Привет', body: 'a "b"\nc' })
    expect(await store.get('recent')).toEqual(['x', 'y'])
    expect(await store.get('count')).toBe(0)
  })

  it('returns copies, never the stored object', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const recent = ['x']
    await store.set('recent', recent)
    recent.push('y')
    const a = await store.get('recent')
    a!.push('z')
    expect(await store.get('recent')).toEqual(['x'])
  })

  it('returns the fallback only when there is no value', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    expect(await store.get('theme', 'light')).toBe('light')
    await store.set('theme', 'dark')
    expect(await store.get('theme', 'light')).toBe('dark')
    await store.set('count', 0)
    expect(await store.get('count', 5)).toBe(0)
  })

  it('treats set(key, undefined) as remove', async () => {
    const store = createAsyncStore<{ a: number | undefined }>({ namespace: 'app' })
    await store.set('a', 1)
    expect(await store.set('a', undefined)).toBe(true)
    expect(await raw('app:a')).toBeUndefined()
  })

  it('lists only the live keys of its own namespace', async () => {
    await putRaw('other:theme', { v: 1, d: 'x' })
    await putRaw('appx', { v: 1, d: 'x' })
    await putRaw('app:broken', 'not an envelope')
    const store = createAsyncStore<Schema & { 'a:b': number }>({ namespace: 'app' })
    await store.set('theme', 'dark')
    await store.set('a:b', 1)
    await store.set('count', 1, { ttl: 1000 })
    vi.setSystemTime(NOW + 1000)
    expect(new Set(await store.keys())).toEqual(new Set(['a:b', 'theme']))
  })

  it('clear() removes every key of this namespace and nothing else', async () => {
    await putRaw('other:theme', 1)
    await putRaw('app', 1)
    await putRaw('appx:a', 1)
    await putRaw('plain', 1)
    await putRaw('app:broken', 'not an envelope')
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark')
    await store.set('count', 1)
    await store.clear()
    expect(await store.keys()).toEqual([])
    expect(await raw('app:broken')).toBeUndefined()
    expect(new Set(await allKeys())).toEqual(new Set(['app', 'appx:a', 'other:theme', 'plain']))
  })

  it('keeps namespaces apart', async () => {
    const a = createAsyncStore<Schema>({ namespace: 'a' })
    const b = createAsyncStore<Schema>({ namespace: 'b' })
    await a.set('theme', 'dark')
    expect(await b.get('theme')).toBeUndefined()
    await b.clear()
    expect(await a.get('theme')).toBe('dark')
  })

  it('keeps databases apart', async () => {
    const a = createAsyncStore<Schema>({ namespace: 'app' })
    const b = createAsyncStore<Schema>({ namespace: 'app', database: 'other' })
    await a.set('theme', 'dark')
    expect(await b.get('theme')).toBeUndefined()
    await b.set('theme', 'light')
    expect(await raw('app:theme', 'other')).toEqual({ v: 1, d: 'light' })
    expect(await a.get('theme')).toBe('dark')
  })

  it('shares data between stores of the same database', async () => {
    await createAsyncStore<Schema>({ namespace: 'app' }).set('theme', 'dark')
    expect(await createAsyncStore<Schema>({ namespace: 'app' }).get('theme')).toBe('dark')
  })

  it.each(['', 'a:b'])('rejects the namespace %j', (namespace) => {
    expect(() => createAsyncStore({ namespace })).toThrow(TypeError)
  })
})

describe('createAsyncStore: backends', () => {
  it("keeps 'memory' stores private and off IndexedDB", async () => {
    const open = vi.spyOn(indexedDB, 'open')
    const a = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    const b = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    await a.set('theme', 'dark')
    expect(await a.backend).toBe('memory')
    expect(await a.get('theme')).toBe('dark')
    expect(await b.get('theme')).toBeUndefined()
    expect(await a.keys()).toEqual(['theme'])
    expect(open).not.toHaveBeenCalled()
  })

  it('touches nothing until the first call, then opens one connection per database', async () => {
    const open = vi.spyOn(indexedDB, 'open')
    const a = createAsyncStore<Schema>({ namespace: 'a' })
    const b = createAsyncStore<Schema>({ namespace: 'b' })
    expect(open).not.toHaveBeenCalled()
    await Promise.all([a.get('theme'), b.get('theme'), a.set('count', 1)])
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith('frontstash', 1)
  })
})

describe('createAsyncStore: TTL', () => {
  it('stores the expiry time and expires the entry', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark', { ttl: 1000 })
    expect(await raw('app:theme')).toEqual({ v: 1, e: NOW + 1000, d: 'dark' })
    vi.setSystemTime(NOW + 999)
    expect(await store.get('theme')).toBe('dark')
    vi.setSystemTime(NOW + 1000)
    expect(await store.has('theme')).toBe(false)
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await raw('app:theme')).toBeUndefined()
  })

  it('removes the expired entry on get', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark', { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    expect(await store.get('theme')).toBeUndefined()
    expect(await raw('app:theme')).toBeUndefined()
  })

  it.each([
    ['15m', 15 * 60_000],
    ['7d', 7 * 86_400_000],
  ] as const)('accepts the string TTL %s', async (ttl, ms) => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark', { ttl })
    vi.setSystemTime(NOW + ms - 1)
    expect(await store.get('theme')).toBe('dark')
    vi.setSystemTime(NOW + ms)
    expect(await store.get('theme')).toBeUndefined()
  })

  it('rejects with a TypeError for an invalid TTL', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await expect(store.set('theme', 'dark', { ttl: -5 })).rejects.toThrow(TypeError)
    await expect(store.set('theme', 'dark', { ttl: '5w' as never })).rejects.toThrow(TypeError)
    await expect(store.update('count', () => 1, { ttl: 0 })).rejects.toThrow(TypeError)
    expect(await store.keys()).toEqual([])
  })

  it('purgeExpired() removes expired entries of this namespace and returns their number', async () => {
    await putRaw('other:x', { v: 1, e: NOW - 1, d: 1 })
    await putRaw('app:broken', 'not an envelope')
    await putRaw('app:future', { v: 2, e: NOW - 1, d: 1 })
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark', { ttl: 10 })
    await store.set('count', 1, { ttl: 20 })
    await store.set('recent', [], { ttl: 30 })
    await store.set('draft', { title: '', body: '' })
    vi.setSystemTime(NOW + 20)
    expect(await store.purgeExpired()).toBe(2)
    expect(new Set(await store.keys())).toEqual(new Set(['draft', 'recent']))
    expect(await raw('other:x')).toBeDefined()
    expect(await raw('app:broken')).toBe('not an envelope')
    expect(await raw('app:future')).toBeDefined()
    expect(await store.purgeExpired()).toBe(0)
  })
})

const inc = (n: number | undefined) => (n ?? 0) + 1

describe('createAsyncStore: update', () => {
  it('passes the previous value and stores the result', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const fn = vi.fn<(prev: number | undefined) => number>((prev) => (prev ?? 0) + 1)
    expect(await store.update('count', fn)).toBe(true)
    expect(await store.update('count', fn)).toBe(true)
    expect(fn.mock.calls).toEqual([[undefined], [1]])
    expect(await store.get('count')).toBe(2)
  })

  it('keeps the remaining TTL unless a new one is given', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('count', 1, { ttl: 1000 })
    vi.setSystemTime(NOW + 400)
    await store.update('count', (n) => n! + 1)
    vi.setSystemTime(NOW + 1000)
    expect(await store.get('count')).toBeUndefined()

    await store.set('count', 1, { ttl: 1000 })
    await store.update('count', (n) => n! + 1, { ttl: '1h' })
    vi.setSystemTime(NOW + 1000 + 3_599_999)
    expect(await store.get('count')).toBe(2)
  })

  it('starts from undefined when the entry has expired', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('count', 5, { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    await store.update('count', (n) => (n ?? 0) + 1)
    expect(await store.get('count')).toBe(1)
    expect(await raw('app:count')).toEqual({ v: 1, d: 1 })
  })

  // Node has `navigator.locks` from version 24 on.
  it.skipIf(!globalThis.navigator?.locks)(
    'loses no increment under concurrent calls (Web Locks)',
    async () => {
      const request = vi.spyOn(navigator.locks, 'request')
      const a = createAsyncStore<Schema>({ namespace: 'app' })
      const b = createAsyncStore<Schema>({ namespace: 'app' })
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).update('count', inc)),
      )
      expect(results.every(Boolean)).toBe(true)
      expect(await a.get('count')).toBe(20)
      expect(request).toHaveBeenCalledWith('frontstash:frontstash:app:count', expect.any(Function))
    },
  )

  it('loses no increment under concurrent calls without Web Locks (in-tab queue)', async () => {
    vi.stubGlobal('navigator', {})
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await Promise.all(Array.from({ length: 20 }, () => store.update('count', inc)))
    expect(await store.get('count')).toBe(20)
    // A throwing `fn` rejects its own call and does not block the queue.
    const boom = store.update('count', () => {
      throw new Error('boom')
    })
    const next = store.update('count', inc)
    await expect(boom).rejects.toThrow('boom')
    expect(await next).toBe(true)
    expect(await store.get('count')).toBe(21)
  })

  it('runs without a navigator at all', async () => {
    vi.stubGlobal('navigator', undefined)
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    expect(await store.update('count', () => 1)).toBe(true)
  })
})

describe('createAsyncStore: corrupt data', () => {
  it.each([
    ['a value without the envelope', 'dark'],
    ['a foreign object', { theme: 'dark' }],
    ['null', null],
    ['an envelope with a bad expiry', { v: 1, e: 'soon', d: 'dark' }],
  ])('%s → onError(corrupt), get returns the fallback', async (_, record) => {
    await putRaw('app:theme', record)
    const { seen, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await store.get('theme')).toBeUndefined()
    expect(await store.has('theme')).toBe(false)
    expect(seen).toHaveLength(3)
    // A fresh module instance: its own StashError class.
    expect(seen[0]).toMatchObject({ name: 'StashError', code: 'corrupt' })
    expect(seen[0]!.message).toContain('app:theme')
    // The record is left alone; the next set overwrites it.
    expect(await raw('app:theme')).toEqual(record)
    await store.set('theme', 'dark')
    expect(await store.get('theme')).toBe('dark')
  })

  it('does not throw without onError', async () => {
    await putRaw('app:theme', 1)
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    expect(await store.get('theme', 'light')).toBe('light')
  })

  it('treats records from a newer version as corrupt and leaves them alone', async () => {
    await putRaw('app:theme', { v: 3, d: 'dark' })
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2, onError })
    expect(await store.get('theme')).toBeUndefined()
    expect(await store.keys()).toEqual([])
    expect(codes()).toEqual(['corrupt'])
    expect(await raw('app:theme')).toEqual({ v: 3, d: 'dark' })
  })
})

describe('createAsyncStore: structured clone values', () => {
  it('keeps Blob, ArrayBuffer, typed arrays, Date, Map, Set and BigInt natively', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app' })
    const value = {
      blob: new Blob(['hello'], { type: 'text/plain' }),
      buf: new Uint8Array([1, 2, 3]).buffer,
      bytes: new Uint16Array([1, 65535]),
      at: new Date(NOW),
      m: new Map<unknown, unknown>([[1n, new Set([undefined, null])]]),
      n: -0,
      nan: NaN,
      re: /a/gi,
    }
    expect(await store.set('v', value)).toBe(true)
    const out = (await store.get('v')) as typeof value
    expect(out.blob).toBeInstanceOf(Blob)
    expect(out.blob.type).toBe('text/plain')
    expect(await out.blob.text()).toBe('hello')
    expect(out.buf).toBeInstanceOf(ArrayBuffer)
    expect([...new Uint8Array(out.buf)]).toEqual([1, 2, 3])
    expect(out.bytes).toEqual(new Uint16Array([1, 65535]))
    expect(out.at).toEqual(new Date(NOW))
    expect(out.m).toEqual(value.m)
    expect(Object.is(out.n, -0)).toBe(true)
    expect(out.nan).toBeNaN()
    expect(out.re).toEqual(/a/gi)
  })

  // Node before 24 clones a File as a plain Blob, losing its name.
  it.skipIf(Number(process.versions.node.split('.')[0]) < 24)('keeps a File natively', async () => {
    const store = createAsyncStore<{ file: File }>({ namespace: 'app' })
    await store.set('file', new File(['x'], 'a.txt', { type: 'text/plain' }))
    const file = await store.get('file')
    expect(file).toBeInstanceOf(File)
    expect(file!.name).toBe('a.txt')
  })

  it('stores a top-level Blob', async () => {
    const store = createAsyncStore<{ avatar: Blob }>({ namespace: 'app' })
    await store.set('avatar', new Blob([new Uint8Array([0, 255])]))
    const blob = await store.get('avatar')
    expect([...new Uint8Array(await blob!.arrayBuffer())]).toEqual([0, 255])
  })

  it.each([
    ['a function', () => 1],
    ['a symbol', Symbol('x')],
    ['an object with a function', { f: () => 1 }],
  ])('rejects %s with the DataCloneError and writes nothing', async (_, value) => {
    const { seen, onError } = errors()
    for (const backend of ['indexeddb', 'memory'] as const) {
      // oxlint-disable no-await-in-loop -- one backend after the other
      const store = createAsyncStore<Record<string, unknown>>({
        namespace: 'app',
        backend,
        onError,
      })
      await expect(store.set('v', value)).rejects.toMatchObject({ name: 'DataCloneError' })
      await expect(store.update('v', () => value)).rejects.toMatchObject({
        name: 'DataCloneError',
      })
      expect(await store.has('v')).toBe(false)
    }
    expect(seen).toEqual([])
  })
})

describe('types', () => {
  it('follows the schema', () => {
    const store = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    expectTypeOf(createAsyncStore<Schema>).returns.toEqualTypeOf<AsyncStore<Schema>>()
    expectTypeOf(store.get('theme')).toEqualTypeOf<Promise<'light' | 'dark' | undefined>>()
    expectTypeOf(store.get('theme', 'light')).toEqualTypeOf<Promise<'light' | 'dark'>>()
    expectTypeOf(store.keys()).toEqualTypeOf<Promise<(keyof Schema)[]>>()
    expectTypeOf(store.backend).toEqualTypeOf<Promise<'indexeddb' | 'memory'>>()
    expectTypeOf(store.set).returns.toEqualTypeOf<Promise<boolean>>()
    expectTypeOf(store.update).returns.toEqualTypeOf<Promise<boolean>>()
    expectTypeOf(store.purgeExpired).returns.toEqualTypeOf<Promise<number>>()
    expectTypeOf(store.subscribe).returns.toEqualTypeOf<() => void>()
    // Type-level only: never called.
    const typeOnly = () => {
      void store.set('draft', { title: 'a', body: 'b' }, { ttl: '7d' })
      void store.update('count', (n) => (n ?? 0) + 1, { ttl: '1.5h' })
      // @ts-expect-error unknown key
      void store.get('nope')
      // @ts-expect-error wrong value type
      void store.set('theme', 'blue')
      // @ts-expect-error no custom backends
      createAsyncStore<Schema>({ namespace: 'a', backend: 'local' })
      // @ts-expect-error the namespace is required
      createAsyncStore<Schema>({})
    }
    expectTypeOf(typeOnly).toBeFunction()
  })
})
