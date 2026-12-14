// Quota policies of the async store (ADR 8, 9, 17) over a size-limited fake IndexedDB.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { errors, fakeIndexedDB, freshCreateAsyncStore, limitQuota, putRaw, raw } from './idb-env'

const NOW = Date.UTC(2026, 0, 1)
const big = (n: number) => 'x'.repeat(n)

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

const keySet = async (p: Promise<string[]>) => new Set(await p)

describe('async quota: evict-expired (default)', () => {
  it('evicts expired entries of this namespace, then retries', async () => {
    limitQuota(400)
    const store = createAsyncStore<Record<string, string>>({ namespace: 'app' })
    await putRaw('other:old', { v: 1, e: NOW - 1, d: big(40) })
    await store.set('a', big(60), { ttl: 10 })
    await store.set('b', big(60), { ttl: 10 })
    await store.set('keep', big(30))
    vi.setSystemTime(NOW + 10)
    expect(await store.set('c', big(100))).toBe(true)
    expect(await keySet(store.keys())).toEqual(new Set(['c', 'keep']))
    expect(await raw('other:old')).toBeDefined()
  })

  it.each([
    ['a QuotaExceededError thrown by put', {}],
    ['a transaction aborted with QuotaExceededError', { abort: true }],
    ['NS_ERROR_DOM_QUOTA_REACHED', { error: 'NS_ERROR_DOM_QUOTA_REACHED' }],
  ])('handles %s the same way', async (_, how) => {
    limitQuota(200, how)
    const store = createAsyncStore<Record<string, string>>({ namespace: 'app' })
    await store.set('a', big(80), { ttl: 10 })
    vi.setSystemTime(NOW + 10)
    expect(await store.set('b', big(80))).toBe(true)
    expect(await store.keys()).toEqual(['b'])
  })

  it('resolves false and reports quota when nothing has expired', async () => {
    limitQuota(300)
    const { seen, codes, onError } = errors()
    const store = createAsyncStore<Record<string, string>>({ namespace: 'app', onError })
    await store.set('a', big(80), { ttl: 10_000 })
    await store.set('b', big(80))
    expect(await store.set('c', big(80))).toBe(false)
    expect(await keySet(store.keys())).toEqual(new Set(['a', 'b']))
    expect(codes()).toEqual(['quota'])
    expect(seen[0]!.cause).toBeInstanceOf(DOMException)
  })
})

describe('async quota: evict-lru', () => {
  it('evicts expired entries first, then the least recently used ones', async () => {
    limitQuota(300)
    const store = createAsyncStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'evict-lru',
    })
    await store.set('a', big(40))
    vi.setSystemTime(NOW + 1)
    await store.set('b', big(40))
    vi.setSystemTime(NOW + 2)
    await store.set('c', big(40))
    vi.setSystemTime(NOW + 60_001)
    expect(await store.get('a')).toBe(big(40)) // touches 'a', so 'b' is now the least recently used
    vi.setSystemTime(NOW + 60_002)
    expect(await store.set('d', big(80))).toBe(true)
    expect(await keySet(store.keys())).toEqual(new Set(['a', 'c', 'd']))
  })

  it('never evicts the key being written, and gives up when nothing is left', async () => {
    limitQuota(200)
    const { codes, onError } = errors()
    const store = createAsyncStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'evict-lru',
      onError,
    })
    await store.set('a', big(40))
    await store.set('b', big(40))
    expect(await store.set('a', big(200))).toBe(false)
    expect(await store.keys()).toEqual(['a'])
    expect(await store.get('a')).toBe(big(40))
    expect(codes()).toEqual(['quota'])
  })

  it('treats entries without a usage time as the oldest', async () => {
    limitQuota(200)
    await putRaw('app:legacy', { v: 1, d: big(40) })
    const store = createAsyncStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'evict-lru',
    })
    await store.set('fresh', big(40))
    expect(await store.set('next', big(60))).toBe(true)
    expect(await keySet(store.keys())).toEqual(new Set(['fresh', 'next']))
  })
})

const lruStore = () =>
  createAsyncStore<Record<string, string>>({ namespace: 'app', onQuotaExceeded: 'evict-lru' })
const access = async (k: string) => ((await raw(`app:${k}`)) as { a?: number }).a

describe('async evict-lru: access time refresh on get', () => {
  it('rewrites the access time at most once per 60 s per key', async () => {
    const store = lruStore()
    await store.set('k', 'v')
    vi.setSystemTime(NOW + 60_000)
    expect(await store.get('k')).toBe('v') // exactly 60 s old: not older than 60 s yet
    expect(await access('k')).toBe(NOW)
    vi.setSystemTime(NOW + 60_001)
    expect(await store.get('k')).toBe('v')
    expect(await access('k')).toBe(NOW + 60_001)
    vi.setSystemTime(NOW + 100_000)
    await store.get('k')
    expect(await access('k')).toBe(NOW + 60_001)
  })

  it('records a first access time for entries written without one', async () => {
    await putRaw('app:legacy', { v: 1, d: 'x' })
    expect(await lruStore().get('legacy')).toBe('x')
    expect(await access('legacy')).toBe(NOW)
  })

  it('ignores a failing refresh', async () => {
    const store = lruStore()
    await store.set('k', 'v')
    limitQuota(0)
    vi.setSystemTime(NOW + 60_001)
    expect(await store.get('k')).toBe('v')
    expect(await access('k')).toBe(NOW)
  })

  it('never rewrites on get with other policies', async () => {
    const store = createAsyncStore<Record<string, string>>({ namespace: 'app' })
    await store.set('k', 'v')
    vi.setSystemTime(NOW + 3_600_000)
    await store.get('k')
    expect(await raw('app:k')).toEqual({ v: 1, d: 'v' })
  })
})

describe("async quota: 'throw'", () => {
  it('evicts nothing, reports and rejects with a StashError', async () => {
    limitQuota(150)
    const { seen, onError } = errors()
    const store = createAsyncStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'throw',
      onError,
    })
    await store.set('a', big(60), { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    const thrown = await store.set('b', big(60)).catch((err: unknown) => err)
    expect(thrown).toMatchObject({ name: 'StashError', code: 'quota' })
    expect(seen).toEqual([thrown])
    expect(await raw('app:a')).toBeDefined()
  })
})
