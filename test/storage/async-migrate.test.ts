// Versions, migrations (ADR 11) and schema validation (ADR 16) of the async store.
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import type { StandardSchemaV1 } from '../../src/storage/standard-schema'
import type { AsyncStore } from '../../src/storage/types'
import { errors, fakeIndexedDB, freshCreateAsyncStore, limitQuota, putRaw, raw } from './idb-env'

type Schema = {
  theme: 'light' | 'dark'
  recent: string[]
  draft: { title: string; tags: string[] }
}
type Migrate = (old: unknown, from: number) => Partial<Schema> | undefined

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

describe('createAsyncStore: version', () => {
  it('stamps records with the current version (1 by default)', async () => {
    await createAsyncStore<Schema>({ namespace: 'a' }).set('theme', 'dark')
    await createAsyncStore<Schema>({ namespace: 'b', version: 3 }).set('theme', 'dark')
    expect(await raw('a:theme')).toEqual({ v: 1, d: 'dark' })
    expect(await raw('b:theme')).toEqual({ v: 3, d: 'dark' })
  })

  it('drops stale records when there is no migrate', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2 })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await raw('app:theme')).toBeUndefined()
  })
})

describe('createAsyncStore: migrate', () => {
  it('migrates a stale record once and saves it with the new version', async () => {
    await putRaw('app:draft', { v: 1, d: { title: 'Hi' } })
    const migrate = vi.fn<Migrate>((old) => ({
      draft: { ...(old as { draft: { title: string } }).draft, tags: [] },
    }))
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(await store.get('draft')).toEqual({ title: 'Hi', tags: [] })
    expect(await store.get('draft')).toEqual({ title: 'Hi', tags: [] })
    expect(migrate).toHaveBeenCalledTimes(1)
    expect(migrate).toHaveBeenCalledWith({ draft: { title: 'Hi' } }, 1)
    expect(await raw('app:draft')).toEqual({ v: 2, d: { title: 'Hi', tags: [] } })
    await createAsyncStore<Schema>({ namespace: 'app', version: 2, migrate }).get('draft')
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('migrates every stale record of the namespace on first use, so renames work', async () => {
    await putRaw('app:history', { v: 1, d: ['a', 'b'] })
    await putRaw('app:theme', { v: 1, d: 'dark' })
    await putRaw('app:recent', { v: 2, d: ['kept'] })
    await putRaw('other:history', { v: 1, d: ['x'] })
    const migrate = vi.fn<Migrate>((old) => {
      const o = old as Record<string, unknown>
      return 'history' in o ? { recent: o.history as string[] } : (o as Partial<Schema>)
    })
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(await store.get('recent')).toEqual(['a', 'b'])
    expect(await store.get('theme')).toBe('dark')
    expect(migrate).toHaveBeenCalledTimes(2)
    expect(await raw('app:history')).toBeUndefined()
    expect(await raw('app:theme')).toEqual({ v: 2, d: 'dark' })
    expect(await raw('other:history')).toEqual({ v: 1, d: ['x'] })
    expect(new Set(await store.keys())).toEqual(new Set(['recent', 'theme']))
  })

  it('keeps the expiry of the migrated record and skips expired ones', async () => {
    await putRaw('app:theme', { v: 1, e: NOW + 1000, d: 'dark' })
    await putRaw('app:recent', { v: 1, e: NOW - 1, d: ['x'] })
    const migrate = vi.fn<Migrate>((old) => old as Partial<Schema>)
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(await store.get('theme')).toBe('dark')
    expect(await raw('app:theme')).toEqual({ v: 2, e: NOW + 1000, d: 'dark' })
    expect(await store.get('recent')).toBeUndefined()
    expect(await raw('app:recent')).toBeUndefined()
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('deletes the record when migrate returns undefined', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    const store = createAsyncStore<Schema>({
      namespace: 'app',
      version: 2,
      migrate: () => undefined,
    })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await raw('app:theme')).toBeUndefined()
  })

  it('reports a throwing migrate as migration_failed and keeps the data', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    const { seen, codes, onError } = errors()
    const boom = new Error('boom')
    const store = createAsyncStore<Schema>({
      namespace: 'app',
      version: 2,
      onError,
      migrate: () => {
        throw boom
      },
    })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(codes()).toContain('migration_failed')
    expect(seen[0]!.cause).toBe(boom)
    expect(seen[0]!.message).toContain('app:theme')
    expect(await raw('app:theme')).toEqual({ v: 1, d: 'dark' })
    expect(await store.set('theme', 'light')).toBe(true)
    expect(await store.get('theme')).toBe('light')
  })

  it('reports a result that cannot be cloned as migration_failed', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({
      namespace: 'app',
      version: 2,
      onError,
      migrate: () => ({ theme: (() => 1) as never }),
    })
    expect(await store.get('theme')).toBeUndefined()
    expect(codes()).toContain('migration_failed')
  })

  it('reports a migrated record that does not fit as migration_failed', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    limitQuota(0)
    const { codes, onError } = errors()
    const store = createAsyncStore<Schema>({
      namespace: 'app',
      version: 2,
      onError,
      onQuotaExceeded: 'throw',
      migrate: (old) => old as Partial<Schema>,
    })
    expect(await store.get('theme')).toBeUndefined()
    expect(codes()).toEqual(['quota', 'migration_failed', 'quota', 'migration_failed'])
  })

  it('migrates records that another tab writes later, when they are read', async () => {
    const migrate = vi.fn<Migrate>((old) => old as Partial<Schema>)
    const store = createAsyncStore<Schema>({ namespace: 'app', version: 2, migrate })
    expect(await store.get('theme')).toBeUndefined()
    await putRaw('app:theme', { v: 1, d: 'dark' })
    expect(await store.get('theme')).toBe('dark')
    expect(migrate).toHaveBeenCalledTimes(1)
  })

  it('does not run on memory stores without data', async () => {
    const migrate = vi.fn<Migrate>(() => undefined)
    const store = createAsyncStore<Schema>({
      namespace: 'app',
      backend: 'memory',
      version: 2,
      migrate,
    })
    expect(await store.get('theme')).toBeUndefined()
    expect(migrate).not.toHaveBeenCalled()
  })
})

/** A hand-written Standard Schema; `async` makes `validate` return a Promise. */
function schema<T>(check: (v: unknown) => T | undefined, async = false) {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value: unknown) => {
        const out = check(value)
        const r = out === undefined ? { issues: [{ message: 'invalid' }] } : { value: out }
        return async ? Promise.resolve(r) : r
      },
    },
  } as StandardSchemaV1<unknown, T>
}

const theme = schema<'light' | 'dark'>((v) => (v === 'light' || v === 'dark' ? v : undefined))
// Coerces a stored numeric string into a number, asynchronously.
const count = schema((v) => {
  const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN
  return Number.isNaN(n) ? undefined : n
}, true)

describe('createAsyncStore: schema', () => {
  it('returns valid values and awaits async validators', async () => {
    const store = createAsyncStore({ namespace: 'app', schema: { theme, count } })
    await store.set('theme', 'dark')
    await putRaw('app:count', { v: 1, d: '42' })
    expect(await store.get('theme')).toBe('dark')
    // The output is returned, never written back.
    expect(await store.get('count')).toBe(42)
    expect(await raw('app:count')).toEqual({ v: 1, d: '42' })
    expect(await store.update('count', (n) => n! + 1)).toBe(true)
    expect(await store.get('count')).toBe(43)
  })

  it('treats invalid values as corrupt, with the issues as cause, and keeps them', async () => {
    await putRaw('app:theme', { v: 1, d: 'blue' })
    await putRaw('app:count', { v: 1, d: 'many' })
    const { seen, codes, onError } = errors()
    const store = createAsyncStore({ namespace: 'app', schema: { theme, count }, onError })
    expect(await store.get('theme', 'light')).toBe('light')
    expect(await store.has('count')).toBe(false)
    expect(await store.keys()).toEqual([])
    expect(codes()).toEqual(['corrupt', 'corrupt'])
    expect(seen[0]!.cause).toEqual([{ message: 'invalid' }])
    expect(await raw('app:theme')).toEqual({ v: 1, d: 'blue' })
    expect(await store.update('count', (n) => (n ?? 0) + 1)).toBe(true)
    expect(await store.get('count')).toBe(1)
  })

  it('validates migrated records', async () => {
    await putRaw('app:theme', { v: 1, d: 'dark' })
    const { codes, onError } = errors()
    const store = createAsyncStore({
      namespace: 'app',
      version: 2,
      schema: { theme },
      migrate: () => ({ theme: 'blue' as never }),
      onError,
    })
    expect(await store.get('theme')).toBeUndefined()
    expect(codes()).toEqual(['corrupt'])
    expect(await raw('app:theme')).toEqual({ v: 2, d: 'blue' })
  })

  it('infers S from the schema', () => {
    const store = createAsyncStore({
      namespace: 'app',
      backend: 'memory',
      schema: { theme, count },
    })
    expectTypeOf(store).toEqualTypeOf<AsyncStore<{ theme: 'light' | 'dark'; count: number }>>()
  })
})
