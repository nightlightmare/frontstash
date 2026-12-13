// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StashError } from '../../src/shared/errors'
import { isQuotaError } from '../../src/storage/evict'
import { MemoryStorage } from '../../src/storage/memory'
import { createStore } from '../../src/storage/store'

const NOW = Date.UTC(2026, 0, 1)

/** A MemoryStorage that holds at most `limit` characters (keys + values), like a real quota. */
class LimitedStorage extends MemoryStorage {
  constructor(
    private limit: number,
    private error: () => unknown = () => new DOMException('full', 'QuotaExceededError'),
  ) {
    super()
  }
  used(): number {
    let n = 0
    for (let i = 0; i < this.length; i++) {
      const k = this.key(i)!
      n += k.length + this.getItem(k)!.length
    }
    return n
  }
  override setItem(k: string, v: string): void {
    const old = this.getItem(k)
    const next = this.used() - (old === null ? 0 : k.length + old.length) + k.length + v.length
    if (next > this.limit) throw this.error()
    super.setItem(k, v)
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

const big = (n: number) => 'x'.repeat(n)

describe('isQuotaError', () => {
  it.each([
    ['QuotaExceededError', new DOMException('full', 'QuotaExceededError')],
    ['code 22 (old WebKit)', { code: 22, name: 'Error' }],
    ['NS_ERROR_DOM_QUOTA_REACHED (old Firefox)', { name: 'NS_ERROR_DOM_QUOTA_REACHED' }],
    ['code 1014 (old Firefox)', { code: 1014 }],
  ])('detects %s', (_, err) => {
    expect(isQuotaError(err)).toBe(true)
  })

  it.each([
    null,
    undefined,
    'QuotaExceededError',
    new Error('x'),
    new DOMException('x', 'SecurityError'),
  ])('ignores %s', (err) => {
    expect(isQuotaError(err)).toBe(false)
  })
})

describe('quota: evict-expired (default)', () => {
  it('evicts expired entries of this namespace, then retries', () => {
    const backend = new LimitedStorage(340)
    const store = createStore<Record<string, string>>({ namespace: 'app', backend })
    backend.setItem('other:old', `{"v":1,"e":${NOW - 1},"d":"${big(40)}"}`)
    store.set('a', big(60), { ttl: 10 })
    store.set('b', big(60), { ttl: 10 })
    store.set('keep', big(30))
    vi.setSystemTime(NOW + 10)
    expect(store.set('c', big(100))).toBe(true)
    expect(store.keys()).toEqual(['keep', 'c'])
    expect(backend.getItem('other:old')).not.toBeNull()
  })

  it.each([
    ['code 22', () => ({ code: 22 })],
    ['NS_ERROR_DOM_QUOTA_REACHED', () => ({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })],
  ])('handles %s the same way', (_, error) => {
    const backend = new LimitedStorage(150, error)
    const store = createStore<Record<string, string>>({ namespace: 'app', backend })
    store.set('a', big(80), { ttl: 10 })
    vi.setSystemTime(NOW + 10)
    expect(store.set('b', big(80))).toBe(true)
  })

  it('returns false and reports quota when nothing has expired', () => {
    const backend = new LimitedStorage(250)
    const seen: StashError[] = []
    const store = createStore<Record<string, string>>({
      namespace: 'app',
      backend,
      onError: (e) => seen.push(e),
    })
    store.set('a', big(80), { ttl: 10_000 })
    store.set('b', big(80))
    expect(store.set('c', big(80))).toBe(false)
    expect(store.keys()).toEqual(['a', 'b'])
    expect(seen).toHaveLength(1)
    expect(seen[0]!.code).toBe('quota')
    expect(seen[0]!.cause).toBeInstanceOf(DOMException)
  })

  it("works the same on the 'local' backend", async () => {
    // happy-dom's Storage cannot be spied on and restored, so localStorage becomes a LimitedStorage.
    const local = new LimitedStorage(150)
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(local as unknown as Storage)
    vi.resetModules()
    const fresh = await import('../../src/storage/store')
    const store = fresh.createStore<Record<string, string>>({ namespace: 'app' })
    store.set('old', big(80), { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    expect(store.backend).toBe('local')
    expect(store.set('new', big(80))).toBe(true)
    expect(local.getItem('app:old')).toBeNull()
    expect(store.get('new')).toBe(big(80))
  })
})

describe('quota: evict-lru', () => {
  it('evicts expired entries first, then the least recently used ones', () => {
    const backend = new LimitedStorage(300)
    const store = createStore<Record<string, string>>({
      namespace: 'app',
      backend,
      onQuotaExceeded: 'evict-lru',
    })
    store.set('a', big(40))
    vi.setSystemTime(NOW + 1)
    store.set('b', big(40))
    vi.setSystemTime(NOW + 2)
    store.set('c', big(40))
    vi.setSystemTime(NOW + 3)
    expect(store.get('a')).toBe(big(40)) // touches 'a', so 'b' is now the least recently used
    vi.setSystemTime(NOW + 4)
    expect(store.set('d', big(80))).toBe(true)
    expect(store.keys()).toEqual(['a', 'c', 'd'])
  })

  it('never evicts the key being written, and gives up when nothing is left', () => {
    const backend = new LimitedStorage(160)
    const seen: StashError[] = []
    const store = createStore<Record<string, string>>({
      namespace: 'app',
      backend,
      onQuotaExceeded: 'evict-lru',
      onError: (e) => seen.push(e),
    })
    store.set('a', big(40))
    store.set('b', big(40))
    expect(store.set('a', big(200))).toBe(false)
    expect(store.keys()).toEqual(['a'])
    expect(store.get('a')).toBe(big(40))
    expect(seen.map((e) => e.code)).toEqual(['quota'])
  })

  it('treats entries without a usage time as the oldest', () => {
    const backend = new LimitedStorage(200)
    backend.setItem('app:legacy', `{"v":1,"d":"${big(40)}"}`)
    const store = createStore<Record<string, string>>({
      namespace: 'app',
      backend,
      onQuotaExceeded: 'evict-lru',
    })
    store.set('fresh', big(40))
    expect(store.set('next', big(60))).toBe(true)
    expect(store.keys()).toEqual(['fresh', 'next'])
  })
})

describe("quota: 'throw'", () => {
  it('evicts nothing, reports and throws a StashError', () => {
    const backend = new LimitedStorage(150)
    const seen: StashError[] = []
    const store = createStore<Record<string, string>>({
      namespace: 'app',
      backend,
      onQuotaExceeded: 'throw',
      onError: (e) => seen.push(e),
    })
    store.set('a', big(60), { ttl: 1 })
    vi.setSystemTime(NOW + 1)
    let thrown: unknown
    try {
      store.set('b', big(60))
    } catch (err) {
      thrown = err
    }
    expect(thrown).toBeInstanceOf(StashError)
    expect((thrown as StashError).code).toBe('quota')
    expect(seen).toEqual([thrown])
    expect(backend.getItem('app:a')).not.toBeNull()
  })
})
