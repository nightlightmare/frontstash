/* oxlint-disable unicorn/require-post-message-target-origin -- BroadcastChannel stand-in */
// subscribe() of the async store: the local bus and BroadcastChannel tab sync (ADR 12, 17).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { fakeIndexedDB, freshCreateAsyncStore, limitQuota, putRaw } from './idb-env'

type Schema = { theme: 'light' | 'dark'; count: number; at: Date }
type Cb = (value: unknown, source: 'local' | 'other-tab') => void

/** A synchronous stand-in for BroadcastChannel: delivers to every other open channel of the name. */
class FakeChannel {
  static open = new Set<FakeChannel>()
  static created: FakeChannel[] = []
  static posts: [name: string, data: unknown][] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  constructor(readonly name: string) {
    FakeChannel.open.add(this)
    FakeChannel.created.push(this)
  }
  postMessage(data: unknown): void {
    FakeChannel.posts.push([this.name, data])
    for (const c of FakeChannel.open)
      if (c !== this && c.name === this.name) c.onmessage?.({ data })
  }
  close(): void {
    FakeChannel.open.delete(this)
  }
  static reset(): void {
    FakeChannel.open.clear()
    FakeChannel.created = []
    FakeChannel.posts = []
  }
}

/** What another tab does: write the record, then post the key. */
async function fromOtherTab(k: string, record: unknown, database = 'frontstash') {
  await putRaw(k, record, database)
  new FakeChannel(`frontstash:${database}`).postMessage({ k })
}

const receivers = () => [...FakeChannel.open].map((c) => c.name)
/** Lets pending subscriptions and callbacks (each runs a read) settle. */
const settle = () => new Promise((r) => setTimeout(r, 20))

let createAsyncStore: typeof Create
beforeEach(async () => {
  fakeIndexedDB()
  FakeChannel.reset()
  vi.stubGlobal('BroadcastChannel', FakeChannel)
  createAsyncStore = await freshCreateAsyncStore()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('async subscribe: this tab', () => {
  it('fires on set, update, remove and clear with source "local"', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('count', cb)
    await store.set('count', 1)
    await store.update('count', (n) => (n ?? 0) + 1)
    await store.remove('count')
    await store.set('count', 5)
    await store.clear()
    await vi.waitFor(() => expect(cb).toHaveBeenCalledTimes(5))
    expect(cb.mock.calls).toEqual([
      [1, 'local'],
      [2, 'local'],
      [undefined, 'local'],
      [5, 'local'],
      [undefined, 'local'],
    ])
  })

  it('only fires for its own key, namespace and database', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    await store.set('count', 1)
    await createAsyncStore<Schema>({ namespace: 'other' }).set('theme', 'dark')
    await createAsyncStore<Schema>({ namespace: 'app', database: 'db2' }).set('theme', 'dark')
    await settle()
    expect(cb).not.toHaveBeenCalled()
  })

  it('fires for writes made by another store over the same database', async () => {
    const a = createAsyncStore<Schema>({ namespace: 'app' })
    const b = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    a.subscribe('theme', cb)
    await a.backend
    await b.set('theme', 'dark')
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith('dark', 'local'))
  })

  it('keeps memory stores private and off BroadcastChannel', async () => {
    const a = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    const b = createAsyncStore<Schema>({ namespace: 'app', backend: 'memory' })
    const cb = vi.fn<Cb>()
    a.subscribe('theme', cb)
    await b.set('theme', 'dark')
    await settle()
    expect(cb).not.toHaveBeenCalled()
    await a.set('theme', 'light')
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith('light', 'local'))
    expect(FakeChannel.created).toEqual([])
  })

  it('delivers cloned values', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('at', cb)
    await store.set('at', new Date(5))
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith(new Date(5), 'local'))
  })

  it('does not fire when a write fails', async () => {
    limitQuota(0)
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    expect(await store.set('theme', 'dark')).toBe(false)
    await settle()
    expect(cb).not.toHaveBeenCalled()
    expect(FakeChannel.posts).toEqual([])
  })

  it('fires and posts when evict-lru removes a live entry', async () => {
    limitQuota(200)
    const store = createAsyncStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'evict-lru',
    })
    await store.set('old', 'x'.repeat(60))
    const cb = vi.fn<Cb>()
    store.subscribe('old', cb)
    FakeChannel.posts = []
    expect(await store.set('new', 'y'.repeat(100))).toBe(true)
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith(undefined, 'local'))
    expect(FakeChannel.posts.map(([, d]) => d)).toEqual([{ k: 'app:old' }, { k: 'app:new' }])
  })

  it('stops after unsubscribe, also before the backend is known', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const early = vi.fn<Cb>()
    const late = vi.fn<Cb>()
    store.subscribe('theme', early)()
    const off = store.subscribe('theme', late)
    await store.backend
    off()
    off()
    await store.set('theme', 'dark')
    await settle()
    expect(early).not.toHaveBeenCalled()
    expect(late).not.toHaveBeenCalled()
  })
})

describe('async subscribe: other tabs', () => {
  it('posts { k } from a short-lived channel after every successful change', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    await store.set('theme', 'dark')
    await store.update('count', () => 1)
    await store.remove('theme')
    await store.clear()
    expect(FakeChannel.posts).toEqual([
      ['frontstash:frontstash', { k: 'app:theme' }],
      ['frontstash:frontstash', { k: 'app:count' }],
      ['frontstash:frontstash', { k: 'app:theme' }],
      ['frontstash:frontstash', { k: 'app:count' }],
    ])
    expect(FakeChannel.created).toHaveLength(4)
    expect(receivers()).toEqual([])
  })

  it('calls back with source "other-tab" and the fresh value', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    await store.backend
    await fromOtherTab('app:theme', { v: 1, d: 'dark' })
    await fromOtherTab('app:count', { v: 1, d: 1 })
    await vi.waitFor(() => expect(cb.mock.calls).toEqual([['dark', 'other-tab']]))
  })

  it('does not hear its own posts as another tab', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    await store.backend
    await store.set('theme', 'dark')
    await vi.waitFor(() => expect(cb).toHaveBeenCalled())
    await settle()
    expect(cb.mock.calls).toEqual([['dark', 'local']])
    // Posted through the open receiver, so other tabs still hear it.
    expect(FakeChannel.posts).toEqual([['frontstash:frontstash', { k: 'app:theme' }]])
    expect(FakeChannel.created).toHaveLength(1)
  })

  it('ignores malformed messages', async () => {
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    store.subscribe('theme', cb)
    await store.backend
    const other = new FakeChannel('frontstash:frontstash')
    other.postMessage(null)
    other.postMessage({})
    other.postMessage('app:theme')
    await settle()
    expect(cb).not.toHaveBeenCalled()
  })

  it('opens one receiver per database while subscribed and closes it after the last unsubscribe', async () => {
    const a = createAsyncStore<Schema>({ namespace: 'app' })
    const b = createAsyncStore<Schema>({ namespace: 'other' })
    const c = createAsyncStore<Schema>({ namespace: 'app', database: 'db2' })
    expect(receivers()).toEqual([])
    const offs = [
      a.subscribe('theme', () => {}),
      b.subscribe('count', () => {}),
      c.subscribe('theme', () => {}),
    ]
    // Subscriptions register once the backend is known.
    await Promise.all([a.backend, b.backend, c.backend])
    expect(receivers()).toEqual(['frontstash:frontstash', 'frontstash:db2'])
    offs[0]!()
    expect(receivers()).toEqual(['frontstash:frontstash', 'frontstash:db2'])
    offs[1]!()
    offs[2]!()
    expect(receivers()).toEqual([])
    // A new subscription opens a new receiver.
    const off = a.subscribe('theme', () => {})
    await a.backend
    expect(receivers()).toEqual(['frontstash:frontstash'])
    off()
    expect(receivers()).toEqual([])
  })

  it('works without BroadcastChannel (this tab only)', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    const store = createAsyncStore<Schema>({ namespace: 'app' })
    const cb = vi.fn<Cb>()
    const off = store.subscribe('theme', cb)
    expect(await store.set('theme', 'dark')).toBe(true)
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith('dark', 'local'))
    off()
  })
})
