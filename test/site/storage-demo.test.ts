// The storage demo's helpers (site/src/storage/): the fake-quota StorageLike and the v1 → v2
// migration (docs/design/promo.md Q16).
import { describe, expect, it } from 'vitest'
import { migrateProfile, openV2, PROFILE_KEY, v1Envelope } from '../../site/src/storage/migration'
import { FakeQuotaStorage, QUOTA, runQuotaScenario } from '../../site/src/storage/quota'
import { createStore } from '../../src/storage'
import { isQuotaError } from '../../src/storage/evict'

describe('FakeQuotaStorage', () => {
  it('has a 4 KB quota by default', () => {
    expect(QUOTA).toBe(4096)
    expect(new FakeQuotaStorage().quota).toBe(4096)
  })

  it('stores up to the quota and throws QuotaExceededError past it', () => {
    const s = new FakeQuotaStorage()
    s.setItem('k', 'x'.repeat(4095))
    expect(s.used).toBe(4096)
    expect(s.getItem('k')).toHaveLength(4095)
    let error: unknown
    try {
      s.setItem('j', '')
    } catch (err) {
      error = err
    }
    expect(error).toBeInstanceOf(DOMException)
    expect((error as DOMException).name).toBe('QuotaExceededError')
    expect(isQuotaError(error)).toBe(true)
    // A failed write changes nothing.
    expect(s.getItem('j')).toBeNull()
    expect(s.length).toBe(1)
  })

  it('counts an overwritten value once', () => {
    const s = new FakeQuotaStorage(10)
    s.setItem('a', '123456789')
    s.setItem('a', '987654321')
    expect(s.getItem('a')).toBe('987654321')
    expect(() => s.setItem('a', '1234567890')).toThrow(DOMException)
    expect(s.getItem('a')).toBe('987654321')
  })

  it('implements the rest of StorageLike', () => {
    const s = new FakeQuotaStorage()
    s.setItem('a', '1')
    s.setItem('b', '2')
    expect(s.length).toBe(2)
    expect([s.key(0), s.key(1), s.key(2)]).toEqual(['a', 'b', null])
    expect(s.keys()).toEqual(['a', 'b'])
    expect(s.getItem('c')).toBeNull()
    s.removeItem('a')
    expect(s.keys()).toEqual(['b'])
    expect(s.used).toBe(2)
  })

  it('makes a store report quota and return false', () => {
    const errors: string[] = []
    const store = createStore<{ big: string }>({
      namespace: 'frontstash-demo-quota',
      backend: new FakeQuotaStorage(),
      onError: (err) => errors.push(err.code),
    })
    expect(store.set('big', 'x'.repeat(5000))).toBe(false)
    expect(errors).toEqual(['quota'])
  })
})

describe('runQuotaScenario', () => {
  it('evict-expired removes the expired entries and writes', async () => {
    const run = await runQuotaScenario('evict-expired')
    expect(run.before.keys).toEqual(['first', 'second', 'third'])
    expect(run.ok).toBe(true)
    expect(run.removed).toEqual(['first', 'second', 'third'])
    expect(run.after.keys).toEqual(['report'])
    expect(run.after.used).toBeLessThanOrEqual(QUOTA)
    expect(run.errors).toEqual([])
  })

  it('evict-lru drops the least recently used entry', async () => {
    const run = await runQuotaScenario('evict-lru')
    expect(run.ok).toBe(true)
    expect(run.removed).toEqual(['first'])
    expect(run.after.keys).toEqual(['second', 'third', 'report'])
    expect(run.errors).toEqual([])
  })

  it('quota: set returns false and onError gets quota', async () => {
    const run = await runQuotaScenario('quota')
    expect(run.ok).toBe(false)
    expect(run.removed).toEqual([])
    expect(run.after).toEqual(run.before)
    expect(run.errors).toEqual(['quota'])
  })
})

describe('migrateProfile', () => {
  it('splits a v1 name into first and last', () => {
    expect(migrateProfile({ profile: { name: 'Ada King Lovelace' } }, 1)).toEqual({
      profile: { first: 'Ada', last: 'King Lovelace' },
    })
    expect(migrateProfile({ profile: { name: '  Plato ' } }, 1)).toEqual({
      profile: { first: 'Plato', last: '' },
    })
  })

  it('drops records it does not understand', () => {
    expect(migrateProfile({ profile: { name: 42 } }, 1)).toBeUndefined()
    expect(migrateProfile({ other: 1 }, 1)).toBeUndefined()
    expect(migrateProfile(null, 1)).toBeUndefined()
    expect(migrateProfile({ profile: { name: 'A B' } }, 0)).toBeUndefined()
  })

  it('upgrades the raw v1 envelope through createStore', () => {
    const backend = new FakeQuotaStorage()
    backend.setItem(PROFILE_KEY, v1Envelope())
    const store = openV2(backend)
    expect(store.get('profile')).toEqual({ first: 'Ada', last: 'King Lovelace' })
    expect(JSON.parse(backend.getItem(PROFILE_KEY)!)).toEqual({
      v: 2,
      d: { first: 'Ada', last: 'King Lovelace' },
    })
  })
})
