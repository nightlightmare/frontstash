// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { createStore as Create } from '../../src/storage/store'
import type { StorageLike } from '../../src/storage/types'

// The local bus is module state: give every test a fresh module, so subscriptions never leak.
let createStore: typeof Create
beforeEach(async () => {
  vi.resetModules()
  ;({ createStore } = await import('../../src/storage/store'))
})

type Schema = { theme: 'light' | 'dark'; count: number; at: Date }
type Cb = (value: unknown, source: 'local' | 'other-tab') => void

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

/** What another tab does: write the raw value, then this tab receives a `storage` event. */
function fromOtherTab(key: string | null, value: string | null, area: Storage = localStorage) {
  if (key === null) area.clear()
  else if (value === null) area.removeItem(key)
  else area.setItem(key, value)
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value, storageArea: area }))
}

describe('subscribe: this tab', () => {
  it('fires on set, update, remove and clear with source "local"', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('count', cb)
    store.set('count', 1)
    store.update('count', (n) => (n ?? 0) + 1)
    store.remove('count')
    store.set('count', 5)
    store.clear()
    expect(cb.mock.calls).toEqual([
      [1, 'local'],
      [2, 'local'],
      [undefined, 'local'],
      [5, 'local'],
      [undefined, 'local'],
    ])
  })

  it('only fires for its own key', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    store.set('count', 1)
    createStore<Schema>({ namespace: 'other' }).set('theme', 'dark')
    expect(cb).not.toHaveBeenCalled()
  })

  it('fires for writes made by another store over the same storage', () => {
    const a = createStore<Schema>({ namespace: 'app' })
    const b = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    a.subscribe('theme', cb)
    b.set('theme', 'dark')
    expect(cb).toHaveBeenCalledWith('dark', 'local')
  })

  it('keeps memory stores private', () => {
    const a = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    const b = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    const cb = vi.fn<Cb>()
    a.subscribe('theme', cb)
    b.set('theme', 'dark')
    expect(cb).not.toHaveBeenCalled()
    a.set('theme', 'light')
    expect(cb).toHaveBeenCalledWith('light', 'local')
  })

  it('delivers deserialized values', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('at', cb)
    store.set('at', new Date(5))
    expect(cb.mock.calls[0]![0]).toEqual(new Date(5))
  })

  it('does not fire when a write fails', () => {
    const backend: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
      removeItem: () => {},
      key: () => null,
      length: 0,
    }
    const store = createStore<Schema>({ namespace: 'app', backend })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    expect(store.set('theme', 'dark')).toBe(false)
    expect(cb).not.toHaveBeenCalled()
  })

  it('fires when evict-lru removes a live entry', () => {
    let full = true
    const data = new Map<string, string>()
    const backend: StorageLike = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        if (full && k === 'app:theme') {
          full = false
          throw new DOMException('full', 'QuotaExceededError')
        }
        data.set(k, v)
      },
      removeItem: (k) => void data.delete(k),
      key: (i) => [...data.keys()][i] ?? null,
      get length() {
        return data.size
      },
    }
    const store = createStore<Schema>({ namespace: 'app', backend, onQuotaExceeded: 'evict-lru' })
    store.set('count', 1)
    const cb = vi.fn<Cb>()
    store.subscribe('count', cb)
    expect(store.set('theme', 'dark')).toBe(true)
    expect(cb).toHaveBeenCalledWith(undefined, 'local')
  })

  it('stops after unsubscribe', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    const off = store.subscribe('theme', cb)
    off()
    off()
    store.set('theme', 'dark')
    fromOtherTab('app:theme', '{"v":1,"d":"light"}')
    expect(cb).not.toHaveBeenCalled()
  })

  it('isolates a throwing subscriber and rethrows its error asynchronously', () => {
    vi.useFakeTimers()
    const store = createStore<Schema>({ namespace: 'app' })
    const boom = new Error('boom')
    const cb = vi.fn<Cb>()
    const off = store.subscribe('theme', () => {
      throw boom
    })
    store.subscribe('theme', cb)
    expect(store.set('theme', 'dark')).toBe(true)
    expect(cb).toHaveBeenCalledWith('dark', 'local')
    expect(() => vi.runAllTimers()).toThrow(boom)
    off()
  })
})

describe('subscribe: other tabs', () => {
  it('fires on a storage event for its key with source "other-tab"', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    fromOtherTab('app:theme', '{"v":1,"d":"dark"}')
    fromOtherTab('app:theme', null)
    expect(cb.mock.calls).toEqual([
      ['dark', 'other-tab'],
      [undefined, 'other-tab'],
    ])
  })

  it('fires for every key when another tab clears the storage', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    store.set('theme', 'dark')
    const theme = vi.fn<Cb>()
    const count = vi.fn<Cb>()
    store.subscribe('theme', theme)
    store.subscribe('count', count)
    fromOtherTab(null, null)
    expect(theme).toHaveBeenCalledWith(undefined, 'other-tab')
    expect(count).toHaveBeenCalledWith(undefined, 'other-tab')
  })

  it('ignores other keys, namespaces and storage areas', () => {
    const store = createStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    fromOtherTab('app:count', '{"v":1,"d":1}')
    fromOtherTab('other:theme', '{"v":1,"d":"dark"}')
    fromOtherTab('app:theme', '{"v":1,"d":"dark"}', sessionStorage)
    expect(cb).not.toHaveBeenCalled()
  })

  it('works for session stores', () => {
    const store = createStore<Schema>({ namespace: 'app', backend: 'session' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    fromOtherTab('app:theme', '{"v":1,"d":"dark"}', sessionStorage)
    expect(cb).toHaveBeenCalledWith('dark', 'other-tab')
  })

  it('migrates values written by a tab running an older version', () => {
    const store = createStore<Schema>({
      namespace: 'app',
      version: 2,
      migrate: (old) => ({ count: (old as { count: number }).count * 10 }),
    })
    const cb = vi.fn<Cb>()
    store.subscribe('count', cb)
    fromOtherTab('app:count', '{"v":1,"d":4}')
    expect(cb).toHaveBeenCalledWith(40, 'other-tab')
  })

  it('listens to storage events only while someone is subscribed', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const store = createStore<Schema>({ namespace: 'app' })
    const off1 = store.subscribe('theme', () => {})
    const off2 = store.subscribe('count', () => {})
    expect(add).toHaveBeenCalledWith('storage', expect.any(Function))
    off1()
    expect(remove).not.toHaveBeenCalled()
    off2()
    expect(remove).toHaveBeenCalledWith('storage', add.mock.calls[0]![1])
  })
})

describe('subscribe: types', () => {
  it('types the value by key', () => {
    const store = createStore<Schema>({ namespace: 'app', backend: 'memory' })
    const off = store.subscribe('theme', (value, source) => {
      expectTypeOf(value).toEqualTypeOf<'light' | 'dark' | undefined>()
      expectTypeOf(source).toEqualTypeOf<'local' | 'other-tab'>()
    })
    expectTypeOf(off).toEqualTypeOf<() => void>()
    off()
    // @ts-expect-error unknown key
    expectTypeOf(store.subscribe).toBeCallableWith('nope', () => {})
  })
})
