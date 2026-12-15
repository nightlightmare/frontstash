// `encrypt` in createAsyncStore (docs/spec.md §4.1 "Codecs", ADR 18, design log Q39–Q43).
// Node's WebCrypto stands in for the browser's; e2e/async-store.spec.ts runs real browsers.
import { inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serialize } from '../../src/shared/serialize'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { errors, fakeIndexedDB, freshCreateAsyncStore, putRaw, raw } from './idb-env'

type Record_ = { v: number; e?: number; a?: number; c?: number; d: unknown }

const NOW = Date.UTC(2026, 0, 1)
const big = { rows: Array.from({ length: 300 }, (_, i) => ({ id: i, title: 'Row title' })) }

const aes = (extractable = false): Promise<CryptoKey> =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, extractable, [
    'encrypt',
    'decrypt',
  ]) as Promise<CryptoKey>

/** Decrypts a stored `d` (IV ‖ ciphertext) by hand, the way ADR 18 lays it out. */
const open = async (key: CryptoKey, k: string, d: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: d.subarray(0, 12) as BufferSource,
        additionalData: new TextEncoder().encode(k),
        tagLength: 128,
      },
      key,
      d.subarray(12) as BufferSource,
    ),
  )

let createAsyncStore: typeof Create
let key: CryptoKey
beforeEach(async () => {
  fakeIndexedDB()
  createAsyncStore = await freshCreateAsyncStore()
  key = await aes()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const rec = async (k: string): Promise<Record_> => (await raw(k)) as Record_

describe('createAsyncStore: encrypt', () => {
  it('round-trips values through AES-GCM with flag 2 and IV ‖ ciphertext in d', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', encrypt: { key } })
    const value = { at: new Date(0), n: 1n, tags: new Set(['a']), s: 'Привет' }
    expect(await store.set('v', value, { ttl: '1h' })).toBe(true)
    const r = await rec('app:v')
    expect(r).toMatchObject({ v: 1, e: NOW + 36e5, c: 2 })
    const d = r.d as Uint8Array
    expect(d).toBeInstanceOf(Uint8Array)
    // 12-byte IV, the UTF-8 plaintext, a 16-byte tag.
    const plain = new TextEncoder().encode(serialize(value))
    expect(d.length).toBe(12 + plain.length + 16)
    expect(new TextDecoder().decode(await open(key, 'app:v', d))).toBe(serialize(value))
    expect(await store.get('v')).toStrictEqual(value)
  })

  it('uses a fresh random IV for every write', async () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', encrypt: { key } })
    await store.set('x', 'same')
    const a = (await rec('app:x')).d as Uint8Array
    await store.set('x', 'same')
    const b = (await rec('app:x')).d as Uint8Array
    expect(spy).toHaveBeenCalledTimes(2)
    expect((spy.mock.calls[0]![0] as Uint8Array).length).toBe(12)
    expect(a.subarray(0, 12)).not.toEqual(b.subarray(0, 12))
    expect(a).not.toEqual(b)
  })

  it('reads a record under another key as corrupt with the OperationError as cause', async () => {
    const e = errors()
    await createAsyncStore({ namespace: 'app', encrypt: { key } }).set('x', 'secret')
    const other = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: await aes() },
      onError: e.onError,
    })
    expect(await other.get('x')).toBeUndefined()
    expect(await other.has('x')).toBe(false)
    expect(await other.keys()).toEqual([])
    expect(e.codes()).toEqual(['corrupt', 'corrupt'])
    expect((e.seen[0]!.cause as Error).name).toBe('OperationError')
    // The record is left in place: the right key still reads it.
    expect((await rec('app:x')).c).toBe(2)
  })

  it('binds a record to its key name: a copy under another key is corrupt', async () => {
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
      onError: e.onError,
    })
    await store.set('admin', false)
    await store.set('note', true)
    await putRaw('app:admin', await raw('app:note'))
    await putRaw('other:note', await raw('app:note'))
    expect(await store.get('admin')).toBeUndefined()
    const other = createAsyncStore<Record<string, unknown>>({
      namespace: 'other',
      encrypt: { key },
      onError: e.onError,
    })
    expect(await other.get('note')).toBeUndefined()
    expect(e.codes()).toEqual(['corrupt', 'corrupt'])
    expect(await store.get('note')).toBe(true)
  })

  it('reads tampered ciphertext as corrupt', async () => {
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
      onError: e.onError,
    })
    await store.set('x', 'secret')
    const r = await rec('app:x')
    const d = r.d as Uint8Array
    d[d.length - 1]! ^= 1
    await putRaw('app:x', r)
    expect(await store.get('x')).toBeUndefined()
    // Shorter than an IV.
    await putRaw('app:y', { v: 1, c: 2, d: new Uint8Array(5) })
    expect(await store.get('y')).toBeUndefined()
    expect(e.codes()).toEqual(['corrupt', 'corrupt'])
  })

  it('calls a synchronous key provider once and caches the key', async () => {
    const provider = vi.fn<() => CryptoKey>(() => key)
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
    })
    expect(provider).not.toHaveBeenCalled()
    await Promise.all([store.set('a', 1), store.set('b', 2)])
    expect(await store.get('a')).toBe(1)
    expect(await store.get('b')).toBe(2)
    expect(provider).toHaveBeenCalledTimes(1)
  })

  it('awaits an asynchronous key provider', async () => {
    const provider = vi.fn<() => Promise<CryptoKey>>(async () => key)
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
    })
    await store.set('a', 'x')
    expect(await store.get('a')).toBe('x')
    expect(provider).toHaveBeenCalledTimes(1)
    expect(
      new TextDecoder().decode(await open(key, 'app:a', (await rec('app:a')).d as Uint8Array)),
    ).toBe('"x"')
  })

  it('reports a rejecting key provider as unavailable, fails softly and retries', async () => {
    const e = errors()
    const boom = new Error('no session')
    const provider = vi.fn<() => Promise<CryptoKey>>().mockRejectedValueOnce(boom)
    provider.mockResolvedValue(key)
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
      onError: e.onError,
    })
    expect(await store.set('a', 'x')).toBe(false)
    expect(await raw('app:a')).toBeUndefined()
    expect(e.codes()).toEqual(['unavailable'])
    expect(e.seen[0]!.cause).toBe(boom)
    expect(await store.set('a', 'x')).toBe(true)
    expect(await store.get('a')).toBe('x')
    expect(provider).toHaveBeenCalledTimes(2)
  })

  it('reports a rejecting key provider on reads as unavailable, not corrupt', async () => {
    await createAsyncStore({ namespace: 'app', encrypt: { key } }).set('a', 'x')
    const e = errors()
    const provider = vi.fn<() => CryptoKey>(() => {
      throw new Error('locked')
    })
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
      onError: e.onError,
    })
    expect(await store.get('a')).toBeUndefined()
    expect(await store.keys()).toEqual([])
    expect(e.codes()).toEqual(['unavailable', 'unavailable'])
    provider.mockReturnValue(key)
    expect(await store.get('a')).toBe('x')
  })

  it('fails closed without crypto.subtle: no plaintext is ever written', async () => {
    const provider = vi.fn<() => CryptoKey>(() => key)
    const writer = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
    })
    await writer.set('old', 'secret')
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
      onError: e.onError,
    })
    expect(await store.set('a', 'secret')).toBe(false)
    expect(await store.update('a', () => 'secret')).toBe(false)
    expect(await raw('app:a')).toBeUndefined()
    expect(await store.get('old')).toBeUndefined()
    expect(e.codes()).toEqual(['unavailable', 'unavailable', 'corrupt'])
    expect(provider).not.toHaveBeenCalled()
  })

  it('fails closed without crypto at all', async () => {
    vi.stubGlobal('crypto', undefined)
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
      onError: e.onError,
    })
    expect(await store.set('a', 'secret')).toBe(false)
    expect(await raw('app:a')).toBeUndefined()
    expect(e.codes()).toEqual(['unavailable'])
  })

  it('reads plain records and encrypts them on their next write', async () => {
    const plain = createAsyncStore<Record<string, unknown>>({ namespace: 'app' })
    await plain.set('p', { a: 1 })
    await putRaw('app:json', { v: 1, c: 0, d: new TextEncoder().encode('"\\u0000B7"') })
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', encrypt: { key } })
    expect(await store.get('p')).toEqual({ a: 1 })
    expect(await store.get('json')).toBe(7n)
    expect((await store.keys()).toSorted()).toEqual(['json', 'p'])
    await store.update('p', (v) => v)
    expect((await rec('app:p')).c).toBe(2)
    expect(await store.get('p')).toEqual({ a: 1 })
  })

  it('encrypts every record at once with a version bump and a pass-through migrate', async () => {
    await createAsyncStore({ namespace: 'app' }).set('p', 'x')
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      version: 2,
      migrate: (old) => old as Record<string, unknown>,
      encrypt: { key },
    })
    expect(await store.get('p')).toBe('x')
    expect(await rec('app:p')).toMatchObject({ v: 2, c: 2 })
  })

  it('reads an encrypted record in a store without encrypt as corrupt', async () => {
    await createAsyncStore({ namespace: 'app', encrypt: { key } }).set('a', 'x')
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      onError: e.onError,
    })
    expect(await store.get('a')).toBeUndefined()
    expect(e.codes()).toEqual(['corrupt'])
  })

  it('compresses before encrypting when both are on (flags 1 | 2)', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: true,
      encrypt: { key },
    })
    await store.set('big', big)
    await store.set('small', 'x')
    const r = await rec('app:big')
    expect(r.c).toBe(3)
    expect(inflateRawSync(await open(key, 'app:big', r.d as Uint8Array)).toString()).toBe(
      JSON.stringify(big),
    )
    expect((await rec('app:small')).c).toBe(2)
    expect(await store.get('big')).toStrictEqual(big)
    expect(await store.get('small')).toBe('x')
  })

  it('purges expired records and evicts by LRU without the key', async () => {
    await createAsyncStore({ namespace: 'app', encrypt: { key } }).set('a', 'x', { ttl: 1000 })
    vi.setSystemTime(NOW + 1000)
    const provider = vi.fn<() => CryptoKey>(() => {
      throw new Error('locked')
    })
    const e = errors()
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: provider },
      onError: e.onError,
    })
    expect(await store.purgeExpired()).toBe(1)
    expect(await raw('app:a')).toBeUndefined()
    expect(provider).not.toHaveBeenCalled()
    expect(e.codes()).toEqual([])
  })

  it('refreshes the LRU access time without the key and keeps the record encrypted', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
      onQuotaExceeded: 'evict-lru',
    })
    await store.set('a', 'x')
    const before = await rec('app:a')
    vi.setSystemTime(NOW + 61e3)
    expect(await store.get('a')).toBe('x')
    expect(await rec('app:a')).toEqual({ ...before, a: NOW + 61e3 })
  })

  it('still rejects a top-level binary value with a TypeError', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', encrypt: { key } })
    await expect(store.set('bin', new Uint8Array(4))).rejects.toThrow(TypeError)
    expect(await raw('app:bin')).toBeUndefined()
  })

  it('uses a custom serialize under encryption alone', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key },
      serialize: (v) => `#${v as string}`,
      deserialize: (s) => s.slice(1),
    })
    await store.set('a', 'x')
    expect(
      new TextDecoder().decode(await open(key, 'app:a', (await rec('app:a')).d as Uint8Array)),
    ).toBe('#x')
    expect(await store.get('a')).toBe('x')
  })

  it('works with an extractable key and on the memory backend', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      backend: 'memory',
      encrypt: { key: await aes(true) },
    })
    await store.set('a', [1, 2])
    expect(await store.get('a')).toEqual([1, 2])
  })
})
