// Availability, memory fallback and connection lifecycle of the async store (ADR 17).
import { forceCloseDatabase, IDBDatabase as FakeDatabase, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { errors, fakeIndexedDB, freshCreateAsyncStore, inDb, raw } from './idb-env'

type Schema = { theme: string; count: number; data: unknown }

let createAsyncStore: typeof Create
beforeEach(async () => {
  fakeIndexedDB()
  createAsyncStore = await freshCreateAsyncStore()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Spies on `indexedDB.open` and collects every connection it hands out. */
function connections(): { open: ReturnType<typeof vi.spyOn>; dbs: IDBDatabase[] } {
  const dbs: IDBDatabase[] = []
  const original = indexedDB.open.bind(indexedDB)
  const open = vi.spyOn(indexedDB, 'open').mockImplementation((name, version) => {
    const r = original(name, version)
    r.addEventListener('success', () => dbs.push(r.result as IDBDatabase))
    return r
  })
  return { open, dbs }
}

/** A request that never settles until the test fires its handlers. */
function hangingOpen(): { r: { onsuccess?: () => void; result: { close: () => void } } } {
  const r = { result: { close: vi.fn<() => void>() } } as {
    onsuccess?: () => void
    result: { close: () => void }
  }
  vi.spyOn(indexedDB, 'open').mockReturnValue(r as never)
  return { r }
}

async function exercise(store: ReturnType<typeof Create<Schema>>) {
  expect(await store.set('theme', 'dark')).toBe(true)
  expect(await store.get('theme')).toBe('dark')
  expect(await store.update('count', (n) => (n ?? 0) + 1)).toBe(true)
  expect(new Set(await store.keys())).toEqual(new Set(['count', 'theme']))
  await store.remove('theme')
  expect(await store.has('theme')).toBe(false)
  expect(await store.purgeExpired()).toBe(0)
  await store.clear()
  expect(await store.keys()).toEqual([])
}

describe('availability', () => {
  it.each([
    ['no indexedDB', () => vi.stubGlobal('indexedDB', undefined)],
    [
      'a SecurityError from open',
      () =>
        vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          throw new DOMException('insecure', 'SecurityError')
        }),
    ],
    [
      'an open error',
      () =>
        vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          const r = { error: new DOMException('nope', 'UnknownError') } as {
            error: DOMException
            onerror?: () => void
          }
          setTimeout(() => r.onerror!())
          return r as never
        }),
    ],
  ])('%s → onError(unavailable) and a memory fallback', async (_, breakIt) => {
    breakIt()
    const { seen, codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    expect(await store.backend).toBe('memory')
    await exercise(store)
    expect(codes()).toEqual(['unavailable'])
    expect(seen[0]!.message).toContain('frontstash')
    expect(seen[0]!.cause).toBeDefined()
  })

  it("with fallback: 'none' fails every write and reads nothing", async () => {
    vi.stubGlobal('indexedDB', undefined)
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', fallback: 'none', onError })
    expect(await store.backend).toBe('indexeddb')
    expect(await store.set('theme', 'dark')).toBe(false)
    expect(await store.update('count', () => 1)).toBe(false)
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await store.has('theme')).toBe(false)
    expect(await store.keys()).toEqual([])
    expect(await store.purgeExpired()).toBe(0)
    await store.remove('theme')
    await store.clear()
    expect(await store.set('theme', undefined as never)).toBe(true)
    expect(codes()).toEqual(['unavailable', 'unavailable', 'unavailable'])
  })

  it('gives up on an open blocked for more than 3 s and closes a late connection', async () => {
    vi.useFakeTimers()
    const { r } = hangingOpen()
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    const backend = store.backend
    await vi.advanceTimersByTimeAsync(2999)
    expect(codes()).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(await backend).toBe('memory')
    expect(codes()).toEqual(['unavailable'])
    r.onsuccess!()
    expect(r.result.close).toHaveBeenCalled()
  })

  it('times out behind a real blocked deleteDatabase', async () => {
    // Another tab holds a connection and ignores `versionchange`, so the delete (and every open
    // queued behind it) stays blocked.
    const other = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('frontstash', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('kv')
      r.onsuccess = () => resolve(r.result)
    })
    indexedDB.deleteDatabase('frontstash')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    const backend = store.backend
    await vi.advanceTimersByTimeAsync(3000)
    expect(await backend).toBe('memory')
    expect(codes()).toEqual(['unavailable'])
    other.close()
  })

  it('tries to open again for a store created after a failure', async () => {
    const open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new DOMException('insecure', 'SecurityError')
    })
    expect(await createAsyncStore({ namespace: 'a' }).backend).toBe('memory')
    expect(await createAsyncStore({ namespace: 'b' }).backend).toBe('indexeddb')
    expect(open).toHaveBeenCalledTimes(2)
  })
})

describe('memory fallback', () => {
  it('holds structured clones', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    const data = { at: new Date(0), m: new Map([[1n, new Set(['x'])]]), list: [1] }
    await store.set('data', data)
    data.list.push(2)
    const out = (await store.get('data')) as typeof data
    expect(out).toEqual({ at: new Date(0), m: new Map([[1n, new Set(['x'])]]), list: [1] })
    out.list.push(3)
    expect(((await store.get('data')) as typeof data).list).toEqual([1])
  })
})

describe('connection lifecycle', () => {
  it('closes the connection on versionchange and reopens on the next call', async () => {
    const { open, dbs } = connections()
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark')
    const close = vi.spyOn(dbs[0]!, 'close')
    dbs[0]!.onversionchange!(new Event('versionchange') as IDBVersionChangeEvent)
    expect(close).toHaveBeenCalled()
    expect(await store.get('theme')).toBe('dark')
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('drops a connection the browser closed ("connection lost")', async () => {
    const { open, dbs } = connections()
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark')
    forceCloseDatabase(dbs[0] as never)
    expect(await store.get('theme')).toBe('dark')
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('reopens once and retries after an InvalidStateError', async () => {
    const { open, dbs } = connections()
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    await store.set('theme', 'dark')
    // Closed without an event: the cached connection is stale.
    dbs[0]!.close()
    expect(await store.set('theme', 'light')).toBe(true)
    expect(await store.get('theme')).toBe('light')
    expect(open).toHaveBeenCalledTimes(2)
    expect(codes()).toEqual([])
  })

  it('reports unavailable when the retry fails too', async () => {
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    await store.set('theme', 'dark')
    vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new DOMException('closing', 'InvalidStateError')
    })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await store.set('theme', 'light')).toBe(false)
    expect(codes()).toEqual(['unavailable', 'unavailable'])
  })
})

const fail = () => {
  throw new DOMException('disk', 'UnknownError')
}

describe('database failures after opening', () => {
  it('reports failing scans and removals without throwing', async () => {
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    await store.set('theme', 'dark')
    vi.spyOn(IDBObjectStore.prototype, 'getAllKeys').mockImplementation(fail)
    expect(await store.keys()).toEqual([])
    expect(await store.purgeExpired()).toBe(0)
    vi.restoreAllMocks()
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(fail)
    const cb = vi.fn<() => void>()
    store.subscribe('theme', cb)
    await store.remove('theme')
    await store.clear()
    expect(await store.get('theme')).toBe('dark')
    expect(cb).not.toHaveBeenCalled()
    expect(codes()).toEqual(['unavailable', 'unavailable', 'unavailable', 'unavailable'])
  })

  it('reports an aborted transaction with the request error', async () => {
    const { put } = IDBObjectStore.prototype
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const r = put.call(this, value, key)
      this.transaction.abort()
      return r
    })
    const { seen, codes, onError } = errors()
    const store = createAsyncStore<Schema>({ namespace: 'app', onError })
    expect(await store.set('theme', 'dark')).toBe(false)
    expect(codes()).toEqual(['unavailable'])
    expect(seen[0]!.cause).toMatchObject({ name: 'AbortError' })
    expect(await raw('app:theme')).toBeUndefined()
  })

  it('creates the object store in a new database and reuses an existing one', async () => {
    await inDb((s) => s.put({ v: 1, d: 'dark' }, 'app:theme'))
    expect(await createAsyncStore<Schema>({ namespace: 'app' }).get('theme')).toBe('dark')
  })
})
