// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryStorage } from '../../src/storage/memory'

// The probe result is cached per module instance, so every test loads a fresh copy.
async function load() {
  vi.resetModules()
  return import('../../src/storage/probe')
}

// happy-dom's Storage cannot be spied on and restored, so tests swap in a MemoryStorage.
function fake(kind: 'localStorage' | 'sessionStorage'): MemoryStorage {
  const s = new MemoryStorage()
  vi.spyOn(window, kind, 'get').mockReturnValue(s as unknown as Storage)
  return s
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('isStorageAvailable', () => {
  it('is true when a test write succeeds, and leaves nothing behind', async () => {
    const { isStorageAvailable } = await load()
    const local = fake('localStorage')
    const session = fake('sessionStorage')
    const setLocal = vi.spyOn(local, 'setItem')
    const setSession = vi.spyOn(session, 'setItem')
    expect(isStorageAvailable('local')).toBe(true)
    expect(isStorageAvailable('session')).toBe(true)
    expect(setLocal).toHaveBeenCalledTimes(1)
    expect(setSession).toHaveBeenCalledTimes(1)
    expect(local.length).toBe(0)
    expect(session.length).toBe(0)
  })

  it('caches the result per kind', async () => {
    const { isStorageAvailable } = await load()
    const set = vi.spyOn(fake('localStorage'), 'setItem')
    isStorageAvailable('local')
    isStorageAvailable('local')
    expect(set).toHaveBeenCalledTimes(1)
  })

  it('is false when the test write throws (old Safari private mode, full quota)', async () => {
    const { isStorageAvailable } = await load()
    vi.spyOn(fake('localStorage'), 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'QuotaExceededError')
    })
    expect(isStorageAvailable('local')).toBe(false)
  })

  it('is false when reading the property throws (sandboxed iframe)', async () => {
    const { isStorageAvailable } = await load()
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(isStorageAvailable('session')).toBe(false)
    expect(isStorageAvailable('local')).toBe(true)
  })

  it('is false when the property is missing', async () => {
    const { isStorageAvailable } = await load()
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(undefined as never)
    expect(isStorageAvailable('local')).toBe(false)
  })
})
