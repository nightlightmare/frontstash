// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { StashError } from '../../src/shared/errors'
import { createStore } from '../../src/storage/store'

type Migrate = (old: unknown, from: number) => Partial<Schema> | undefined

type Schema = {
  theme: 'light' | 'dark'
  recent: string[]
  draft: { title: string; tags: string[] }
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
})

function errors() {
  const seen: StashError[] = []
  return { seen, codes: () => seen.map((e) => e.code), onError: (e: StashError) => seen.push(e) }
}

const put = (key: string, v: number, d: unknown, e?: number) =>
  localStorage.setItem(key, JSON.stringify(e === undefined ? { v, d } : { v, e, d }))
const raw = (key: string) => JSON.parse(localStorage.getItem(key)!) as unknown

describe('createStore: version', () => {
  it('stamps records with the current version (1 by default)', () => {
    createStore<Schema>({ namespace: 'a' }).set('theme', 'dark')
    createStore<Schema>({ namespace: 'b', version: 3 }).set('theme', 'dark')
    expect(raw('a:theme')).toEqual({ v: 1, d: 'dark' })
    expect(raw('b:theme')).toEqual({ v: 3, d: 'dark' })
  })

  it('drops stale records when there is no migrate', () => {
    put('app:theme', 1, 'dark')
    const store = createStore<Schema>({ namespace: 'app', version: 2 })
    expect(store.get('theme', 'light')).toBe('light')
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it('treats records from a newer version as corrupt and leaves them alone', () => {
    put('app:theme', 3, 'dark')
    const { codes, onError } = errors()
    const store = createStore<Schema>({ namespace: 'app', version: 2, onError })
    expect(store.get('theme')).toBeUndefined()
    expect(store.has('theme')).toBe(false)
    expect(store.keys()).toEqual([])
    expect(codes()).toEqual(['corrupt', 'corrupt'])
    expect(raw('app:theme')).toEqual({ v: 3, d: 'dark' })
  })
})

describe('createStore: migrate', () => {
  it('migrates a stale record once and saves it with the new version', () => {
    put('app:draft', 1, { title: 'Hi' })
    const migrate = vi.fn<Migrate>((old: unknown, from: number) => {
      expect(from).toBe(1)
      const { draft } = old as { draft: { title: string } }
      return { draft: { ...draft, tags: [] } }
    })
    const store = createStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(store.get('draft')).toEqual({ title: 'Hi', tags: [] })
    expect(store.get('draft')).toEqual({ title: 'Hi', tags: [] })
    expect(migrate).toHaveBeenCalledTimes(1)
    expect(migrate).toHaveBeenCalledWith({ draft: { title: 'Hi' } }, 1)
    expect(raw('app:draft')).toEqual({ v: 2, d: { title: 'Hi', tags: [] } })
    // Another store (or a reload) sees the migrated record and does not migrate again.
    createStore<Schema>({ namespace: 'app', version: 2, migrate }).get('draft')
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('migrates every stale record of the namespace on first use, so renames work', () => {
    put('app:history', 1, ['a', 'b'])
    put('app:theme', 1, 'dark')
    put('app:recent', 2, ['kept'])
    put('other:history', 1, ['x'])
    const migrate = vi.fn<Migrate>((old: unknown) => {
      const o = old as Record<string, unknown>
      return 'history' in o ? { recent: o.history as string[] } : (o as Partial<Schema>)
    })
    const store = createStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(store.get('recent')).toEqual(['a', 'b'])
    expect(store.get('theme')).toBe('dark')
    expect(migrate).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('app:history')).toBeNull()
    expect(raw('app:theme')).toEqual({ v: 2, d: 'dark' })
    expect(raw('other:history')).toEqual({ v: 1, d: ['x'] })
    expect(new Set(store.keys())).toEqual(new Set(['recent', 'theme']))
  })

  it('keeps the expiry of the migrated record and skips expired ones', () => {
    put('app:theme', 1, 'dark', NOW + 1000)
    put('app:recent', 1, ['x'], NOW - 1)
    const migrate = vi.fn<Migrate>((old: unknown) => old as Partial<Schema>)
    const store = createStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(store.get('theme')).toBe('dark')
    expect(raw('app:theme')).toEqual({ v: 2, e: NOW + 1000, d: 'dark' })
    expect(store.get('recent')).toBeUndefined()
    expect(localStorage.getItem('app:recent')).toBeNull()
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('deletes the record when migrate returns undefined', () => {
    put('app:theme', 1, 'dark')
    const store = createStore<Schema>({ namespace: 'app', version: 2, migrate: () => undefined })
    expect(store.get('theme', 'light')).toBe('light')
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it('deletes keys the result sets to undefined', () => {
    put('app:theme', 1, 'dark')
    const store = createStore<Schema>({
      namespace: 'app',
      version: 2,
      migrate: () => ({ theme: undefined }) as never,
    })
    expect(store.has('theme')).toBe(false)
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it('reports a throwing migrate as migration_failed and keeps the data', () => {
    put('app:theme', 1, 'dark')
    const { seen, codes, onError } = errors()
    const boom = new Error('boom')
    const store = createStore<Schema>({
      namespace: 'app',
      version: 2,
      onError,
      migrate: () => {
        throw boom
      },
    })
    expect(() => store.get('theme', 'light')).not.toThrow()
    expect(store.get('theme', 'light')).toBe('light')
    expect(codes()).toContain('migration_failed')
    expect(seen[0]!.cause).toBe(boom)
    expect(seen[0]!.message).toContain('app:theme')
    expect(raw('app:theme')).toEqual({ v: 1, d: 'dark' })
    // set still works and replaces the record with the current version.
    expect(store.set('theme', 'light')).toBe(true)
    expect(store.get('theme')).toBe('light')
  })

  it('reports a result the serializer cannot store as migration_failed', () => {
    put('app:theme', 1, 'dark')
    const { codes, onError } = errors()
    const store = createStore<Schema>({
      namespace: 'app',
      version: 2,
      serialize: JSON.stringify,
      deserialize: JSON.parse,
      onError,
      migrate: () => ({ theme: 1n }) as never,
    })
    expect(store.get('theme')).toBeUndefined()
    expect(codes()).toContain('migration_failed')
  })

  it('migrates records that another tab writes later, when they are read', () => {
    const migrate = vi.fn<Migrate>((old: unknown) => old as Partial<Schema>)
    const store = createStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(store.get('theme')).toBeUndefined()
    put('app:theme', 1, 'dark')
    expect(store.get('theme')).toBe('dark')
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('does not run on SSR or memory stores without data', () => {
    const migrate = vi.fn<Migrate>(() => undefined)
    const store = createStore<Schema>({ namespace: 'app', backend: 'memory', version: 2, migrate })
    expect(store.get('theme')).toBeUndefined()
    expect(migrate).not.toHaveBeenCalled()
  })

  it('runs the README example', () => {
    put('myapp:history', 1, ['a'])
    put('myapp:theme', 1, 'dark')
    const store = createStore<Schema>({
      namespace: 'myapp',
      version: 2,
      migrate: (old, from) =>
        from === 1 && 'history' in (old as object)
          ? { recent: (old as { history: string[] }).history }
          : (old as Partial<Schema>),
    })
    expect(store.get('recent')).toEqual(['a'])
    expect(store.get('theme')).toBe('dark')
    expect(localStorage.getItem('myapp:history')).toBeNull()
  })

  it('types migrate', () => {
    expectTypeOf(createStore<Schema>)
      .parameter(0)
      .toHaveProperty('migrate')
      .toEqualTypeOf<
        ((old: unknown, fromVersion: number) => Partial<Schema> | undefined) | undefined
      >()
    expectTypeOf(createStore<Schema>)
      .parameter(0)
      .toHaveProperty('version')
      .toEqualTypeOf<number | undefined>()
  })
})
