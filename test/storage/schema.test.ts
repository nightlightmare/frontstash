// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { StashError } from '../../src/shared/errors'
import type { StandardSchemaV1 } from '../../src/storage/standard-schema'
import { createStore } from '../../src/storage/store'
import type { Store } from '../../src/storage/types'

const NOW = Date.UTC(2026, 0, 1)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

function errors() {
  const seen: StashError[] = []
  return { seen, onError: (err: StashError) => void seen.push(err) }
}

/** A hand-written Standard Schema: `check` returns the output, or `undefined` for invalid input. */
function schema<T>(
  check: (v: unknown) => T | undefined,
  message = 'invalid',
): StandardSchemaV1<unknown, T> {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) => {
        const out = check(value)
        return out === undefined ? { issues: [{ message }] } : { value: out }
      },
    },
  }
}

const theme = schema<'light' | 'dark'>(
  (v) => (v === 'light' || v === 'dark' ? v : undefined),
  'bad theme',
)
// Coerces a stored numeric string into a number: the output differs from the stored value.
const count = schema((v) => {
  const n = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN
  return Number.isNaN(n) ? undefined : n
})

const raw = (k: string): unknown => JSON.parse(localStorage.getItem(k)!)
const put = (k: string, d: unknown, v = 1) => localStorage.setItem(k, JSON.stringify({ v, d }))

describe('createStore: schema', () => {
  it('returns valid values', () => {
    const store = createStore({ namespace: 'app', schema: { theme } })
    store.set('theme', 'dark')
    expect(store.get('theme')).toBe('dark')
    expect(store.has('theme')).toBe(true)
    expect(store.keys()).toEqual(['theme'])
  })

  it('treats invalid data as corrupt: missing, reported with the issues, left in place', () => {
    put('app:theme', 'blue')
    const { seen, onError } = errors()
    const store = createStore({ namespace: 'app', schema: { theme }, onError })
    expect(store.get('theme')).toBeUndefined()
    expect(store.get('theme', 'light')).toBe('light')
    expect(store.has('theme')).toBe(false)
    expect(seen).toHaveLength(3)
    expect(seen[0]).toBeInstanceOf(StashError)
    expect(seen[0]!.code).toBe('corrupt')
    expect(seen[0]!.message).toBe('app:theme')
    expect(seen[0]!.cause).toEqual([{ message: 'bad theme' }])
    expect(raw('app:theme')).toEqual({ v: 1, d: 'blue' })
  })

  it('keys() skips invalid entries silently', () => {
    put('app:theme', 'blue')
    put('app:count', 3)
    const { seen, onError } = errors()
    const store = createStore({ namespace: 'app', schema: { theme, count }, onError })
    expect(store.keys()).toEqual(['count'])
    expect(seen).toEqual([])
  })

  it('update gets an invalid prev as undefined and overwrites it', () => {
    put('app:theme', 'blue')
    const { seen, onError } = errors()
    const store = createStore({ namespace: 'app', schema: { theme }, onError })
    const fn = vi.fn<(prev: 'light' | 'dark' | undefined) => 'light' | 'dark'>(
      (prev: 'light' | 'dark' | undefined) => prev ?? 'light',
    )
    expect(store.update('theme', fn)).toBe(true)
    expect(fn).toHaveBeenCalledWith(undefined)
    expect(seen.map((e) => e.code)).toEqual(['corrupt'])
    expect(store.get('theme')).toBe('light')
  })

  it('returns the output value but never writes it back', () => {
    put('app:count', '42')
    const store = createStore({ namespace: 'app', schema: { count } })
    expect(store.get('count')).toBe(42)
    expect(store.update('count', (n) => n! + 1)).toBe(true)
    expect(raw('app:count')).toEqual({ v: 1, d: 43 })
    put('app:count', '7')
    expect(store.has('count')).toBe(true)
    expect(raw('app:count')).toEqual({ v: 1, d: '7' })
  })

  it('does not write the output back when refreshing the LRU access time', () => {
    localStorage.setItem('app:count', JSON.stringify({ v: 1, a: 0, d: '5' }))
    const store = createStore({ namespace: 'app', schema: { count }, onQuotaExceeded: 'evict-lru' })
    expect(store.get('count')).toBe(5)
    expect(raw('app:count')).toEqual({ v: 1, a: NOW, d: '5' })
  })

  it('does not validate writes', () => {
    const store = createStore({ namespace: 'app', schema: { theme } })
    expect(store.set('theme', 'blue' as never)).toBe(true)
    expect(raw('app:theme')).toEqual({ v: 1, d: 'blue' })
    expect(store.get('theme')).toBeUndefined()
  })

  it('leaves keys without a schema unchecked', () => {
    const store = createStore<{ theme: 'light' | 'dark'; note: string }>({
      namespace: 'app',
      schema: { theme },
    })
    put('app:note', 123)
    expect(store.get('note')).toBe(123)
    expect(store.keys()).toEqual(['note'])
  })

  it('validates after expiry: expired entries are removed, not validated', () => {
    localStorage.setItem('app:theme', JSON.stringify({ v: 1, e: NOW - 1, d: 'blue' }))
    const validate = vi.fn<(v: unknown) => StandardSchemaV1.Result<'light' | 'dark'>>(
      theme['~standard'].validate as never,
    )
    const { seen, onError } = errors()
    const store = createStore({
      namespace: 'app',
      schema: { theme: { '~standard': { ...theme['~standard'], validate } } },
      onError,
    })
    expect(store.get('theme')).toBeUndefined()
    expect(validate).not.toHaveBeenCalled()
    expect(seen).toEqual([])
    expect(localStorage.getItem('app:theme')).toBeNull()
  })

  it('validates migrated records', () => {
    put('app:theme', 'BLUE', 1)
    put('app:count', 'x', 1)
    const { seen, onError } = errors()
    const store = createStore({
      namespace: 'app',
      version: 2,
      schema: { theme, count },
      migrate: (old) => {
        const o = old as Record<string, unknown>
        return 'theme' in o
          ? { theme: String(o.theme).toLowerCase() as never }
          : { count: o.count as never }
      },
      onError,
    })
    // Migrated on first use; the patch is written as is.
    expect(store.keys()).toEqual([])
    expect(raw('app:theme')).toEqual({ v: 2, d: 'blue' })
    expect(store.get('theme')).toBeUndefined()
    expect(seen.map((e) => e.code)).toEqual(['corrupt'])
    put('app:theme', 'DARK', 1)
    expect(store.get('theme')).toBe('dark')
  })

  it('subscribe delivers the validated value', () => {
    const store = createStore({ namespace: 'app', schema: { count } })
    const seen: unknown[] = []
    const off = store.subscribe('count', (v) => seen.push(v))
    store.set('count', '9' as never)
    store.set('count', true as never)
    off()
    expect(seen).toEqual([9, undefined])
  })

  it('throws a TypeError for an async schema', () => {
    put('app:theme', 'dark')
    const store = createStore({
      namespace: 'app',
      schema: {
        theme: {
          '~standard': {
            version: 1,
            vendor: 'test',
            validate: async (value) => ({ value: value as 'dark' }),
          },
        },
      },
    })
    expect(() => store.get('theme')).toThrow(
      new TypeError('[frontstash] async schema: use createAsyncStore'),
    )
  })

  it('lets a throwing validate propagate', () => {
    put('app:theme', 'dark')
    const store = createStore({
      namespace: 'app',
      schema: {
        theme: {
          '~standard': {
            version: 1,
            vendor: 'test',
            validate: () => {
              throw new Error('boom')
            },
          },
        },
      },
    })
    expect(() => store.get('theme')).toThrow('boom')
  })
})

describe('createStore: schema types', () => {
  it('infers S from the schema map', () => {
    const store = createStore({ namespace: 'app', schema: { theme, count } })
    expectTypeOf(store).toEqualTypeOf<Store<{ theme: 'light' | 'dark'; count: number }>>()
    expectTypeOf(store.get('theme')).toEqualTypeOf<'light' | 'dark' | undefined>()
  })

  it('accepts a schema that matches an explicit S', () => {
    const store = createStore<{ theme: 'light' | 'dark'; n: number }>({
      namespace: 'app',
      schema: { n: count },
    })
    expectTypeOf(store.get('n')).toEqualTypeOf<number | undefined>()
    expectTypeOf(createStore<{ n: number }>)
      .parameter(0)
      .toHaveProperty('schema')
      .toEqualTypeOf<{ n?: StandardSchemaV1<unknown, number> } | undefined>()
  })

  it('rejects a schema that does not match an explicit S', () => {
    expectTypeOf(count).not.toExtend<StandardSchemaV1<unknown, 'light' | 'dark'>>()
    // @ts-expect-error: `count` outputs a number, not a theme
    createStore<{ theme: 'light' | 'dark' }>({ namespace: 'app', schema: { theme: count } })
    // @ts-expect-error: no such key
    createStore<{ theme: 'light' | 'dark' }>({ namespace: 'app', schema: { other: count } })
  })
})
