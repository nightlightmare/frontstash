// @vitest-environment happy-dom
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cookieStorage } from '../../src/storage/cookie'
import { createStore } from '../../src/storage/store'

const NOW = Date.UTC(2026, 0, 1)

// happy-dom's jar keeps `name=` after a `Max-Age=0` write, so tests use a browser-like one:
// insertion order, `Max-Age=0` deletes, pairs longer than `limit` are dropped silently.
let writes: string[]
let limit: number

beforeEach(() => {
  const jar = new Map<string, string>()
  writes = []
  limit = Infinity
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
    set(raw: string) {
      writes.push(raw)
      const [pair, ...attrs] = raw.split(';') as [string, ...string[]]
      if (pair.length > limit) return
      const i = pair.indexOf('=')
      const name = pair.slice(0, i).trim()
      if (attrs.some((a) => /^\s*max-age=0$/i.test(a))) jar.delete(name)
      else jar.set(name, pair.slice(i + 1).trim())
    },
  })
})

afterEach(() => {
  delete (document as { cookie?: string }).cookie
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('cookieStorage in the browser', () => {
  it('behaves like the Web Storage API over document.cookie', () => {
    const s = cookieStorage()
    expect(s.length).toBe(0)
    expect(s.getItem('a')).toBeNull()
    s.setItem('a', '1')
    s.setItem('b', '2')
    s.setItem('a', '3')
    expect(s.getItem('a')).toBe('3')
    expect(s.length).toBe(2)
    expect([s.key(0), s.key(1), s.key(2)]).toEqual(['a', 'b', null])
    s.removeItem('a')
    s.removeItem('missing')
    expect(s.length).toBe(1)
    expect(s.key(0)).toBe('b')
    expect(document.cookie).toBe('b=2')
  })

  it('stores strings, like the real thing', () => {
    const s = cookieStorage()
    s.setItem('n', 5 as never)
    expect(s.getItem('n')).toBe('5')
  })

  it('writes the default attributes', () => {
    const s = cookieStorage()
    s.setItem('app:k', 'v')
    s.removeItem('app:k')
    expect(writes).toEqual([
      'app%3Ak=v;Max-Age=34560000;Path=/;SameSite=lax',
      'app%3Ak=;Max-Age=0;Path=/;SameSite=lax',
    ])
  })

  it('writes the given attributes', () => {
    const s = cookieStorage({
      maxAge: 60,
      path: '/',
      domain: 'localhost',
      sameSite: 'strict',
      secure: false,
    })
    s.setItem('k', 'v')
    s.removeItem('k')
    expect(writes).toEqual([
      'k=v;Max-Age=60;Path=/;Domain=localhost;SameSite=strict',
      'k=;Max-Age=0;Path=/;Domain=localhost;SameSite=strict',
    ])
  })

  it('is Secure by default on https pages', () => {
    limit = -1
    vi.spyOn(document, 'location', 'get').mockReturnValue({ protocol: 'https:' } as Location)
    expect(() => cookieStorage().setItem('k', 'v')).toThrow('k')
    expect(() => cookieStorage({ secure: false }).setItem('k', 'v')).toThrow('k')
    expect(writes).toEqual([
      'k=v;Max-Age=34560000;Path=/;SameSite=lax;Secure',
      'k=v;Max-Age=34560000;Path=/;SameSite=lax',
    ])
  })

  it('round-trips any name and value', () => {
    const s = cookieStorage()
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.string(), (k, v) => {
        s.setItem(k, v)
        expect(s.getItem(k)).toBe(v)
        expect(Array.from({ length: s.length }, (_, i) => s.key(i))).toContain(k)
        s.removeItem(k)
        expect(s.getItem(k)).toBeNull()
      }),
      { numRuns: 200 },
    )
    expect(s.getItem('a b;c=d,%"\\é😀')).toBeNull()
    s.setItem('a b;c=d,%"\\é😀', '; =,%"\\\n😀')
    expect(s.getItem('a b;c=d,%"\\é😀')).toBe('; =,%"\\\n😀')
  })

  it('throws a QuotaExceededError when the browser drops the cookie', () => {
    limit = 4096
    const s = cookieStorage()
    s.setItem('k', 'small')
    const err = (() => {
      try {
        s.setItem('k', 'x'.repeat(5000))
      } catch (e) {
        return e
      }
    })()
    expect(err).toBeInstanceOf(DOMException)
    expect((err as DOMException).name).toBe('QuotaExceededError')
    // The old value is still there: a mismatch is detected, not only a missing cookie.
    expect(s.getItem('k')).toBe('small')
  })

  it('ignores cookies set by others that are not URI-encoded', () => {
    document.cookie = 'raw=100%'
    document.cookie = 'ok=1'
    const s = cookieStorage()
    expect(s.length).toBe(1)
    expect(s.getItem('ok')).toBe('1')
    expect(s.getItem('raw')).toBeNull()
  })

  it('touches nothing at creation', () => {
    const get = vi.fn<() => string>(() => '')
    Object.defineProperty(document, 'cookie', { configurable: true, get, set: get })
    cookieStorage()
    cookieStorage({ cookie: 'a=1' })
    expect(get).not.toHaveBeenCalled()
  })
})

describe('cookieStorage snapshot', () => {
  it('parses a Cookie header: spaces, = in values, malformed pairs', () => {
    const s = cookieStorage({
      cookie: '  a=1 ;b=x=y==; noval; =anon;;c=%7B%22v%22%3A1%7D; bad=%E0%A4%A; d=',
    })
    expect(Array.from({ length: s.length }, (_, i) => s.key(i))).toEqual(['a', 'b', 'c', 'd'])
    expect(s.getItem('a')).toBe('1')
    expect(s.getItem('b')).toBe('x=y==')
    expect(s.getItem('c')).toBe('{"v":1}')
    expect(s.getItem('d')).toBe('')
    expect(s.getItem('noval')).toBeNull()
    expect(s.getItem('bad')).toBeNull()
    expect(s.key(4)).toBeNull()
  })

  it('reads the header, not document.cookie', () => {
    document.cookie = 'a=browser'
    const s = cookieStorage({ cookie: 'a=header' })
    expect(s.getItem('a')).toBe('header')
    expect(cookieStorage({ cookie: '' }).length).toBe(0)
  })

  it('is read-only', () => {
    const s = cookieStorage({ cookie: 'a=1' })
    expect(() => s.setItem('a', '2')).toThrow(TypeError)
    // The server cannot delete the browser's cookies: removal is a no-op.
    expect(() => s.removeItem('a')).not.toThrow()
    expect(s.getItem('a')).toBe('1')
    expect(document.cookie).toBe('')
  })
})

describe('cookieStorage as a store backend', () => {
  type S = { theme: string; big: string; old: string }

  it('round-trips typed values through createStore', () => {
    const store = createStore<{ at: Date; tags: Set<string> }>({
      namespace: 'app',
      backend: cookieStorage(),
    })
    expect(store.set('at', new Date(0))).toBe(true)
    expect(store.set('tags', new Set(['a b', 'é;=']))).toBe(true)
    expect(store.get('at')).toEqual(new Date(0))
    expect(store.get('tags')).toEqual(new Set(['a b', 'é;=']))
    expect(new Set(store.keys())).toEqual(new Set(['at', 'tags']))
    expect(store.backend).toBe('custom')
    store.clear()
    expect(document.cookie).toBe('')
  })

  it('oversize value: set returns false, onError(quota), evict-expired runs', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    limit = 4096
    const codes: string[] = []
    const store = createStore<S>({
      namespace: 'app',
      backend: cookieStorage(),
      onError: (e) => codes.push(e.code),
    })
    store.set('old', 'x', { ttl: 1000 })
    vi.setSystemTime(NOW + 2000)
    expect(store.set('big', 'y'.repeat(5000))).toBe(false)
    expect(codes).toEqual(['quota'])
    // The expired entry was evicted before the retry.
    expect(writes.filter((w) => w.startsWith('app%3Aold=;Max-Age=0'))).toHaveLength(1)
    expect(writes.filter((w) => w.startsWith('app%3Abig='))).toHaveLength(2)
    expect(document.cookie).toBe('')
  })

  it('snapshot writes: set returns false with onError(unavailable)', () => {
    const codes: string[] = []
    const store = createStore<S>({
      namespace: 'app',
      backend: cookieStorage({ cookie: '' }),
      onError: (e) => codes.push(e.code),
    })
    expect(store.set('theme', 'dark')).toBe(false)
    expect(codes).toEqual(['unavailable'])
  })

  it('the server reads an envelope written by the browser store', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const browser = createStore<S>({ namespace: 'app', backend: cookieStorage() })
    browser.set('theme', 'dark', { ttl: '1h' })
    browser.set('old', 'gone', { ttl: 1000 })
    document.cookie = 'other=1'
    const header = document.cookie
    vi.setSystemTime(NOW + 2000)
    const codes: string[] = []
    const server = createStore<S>({
      namespace: 'app',
      backend: cookieStorage({ cookie: header }),
      onError: (e) => codes.push(e.code),
    })
    expect(server.get('theme')).toBe('dark')
    // Expired: reads as missing without throwing, though the snapshot cannot delete it.
    expect(server.get('old')).toBeUndefined()
    expect(server.keys()).toEqual(['theme'])
    expect(codes).toEqual([])
  })
})
