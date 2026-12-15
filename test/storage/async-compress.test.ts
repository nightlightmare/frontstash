// `compress` in createAsyncStore (docs/spec.md §4.1 "Codecs", ADR 18, design log Q35–Q38).
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { errors, fakeIndexedDB, freshCreateAsyncStore, putRaw, raw } from './idb-env'

type Record_ = { v: number; e?: number; a?: number; c?: number; d: unknown }

const NOW = Date.UTC(2026, 0, 1)
const big = { rows: Array.from({ length: 300 }, (_, i) => ({ id: i, title: 'Row title' })) }
const bigJSON = JSON.stringify(big)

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

const rec = async (k: string): Promise<Record_> => (await raw(k)) as Record_

describe('createAsyncStore: compress', () => {
  it('stores values at or above minSize as deflate-raw bytes with flag 1', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    expect(await store.set('big', big)).toBe(true)
    const r = await rec('app:big')
    expect(r).toMatchObject({ v: 1, c: 1 })
    expect(r.d).toBeInstanceOf(Uint8Array)
    expect((r.d as Uint8Array).length * 10).toBeLessThan(bigJSON.length)
    expect(inflateRawSync(r.d as Uint8Array).toString()).toBe(bigJSON)
    expect(await store.get('big')).toStrictEqual(big)
  })

  it('stores smaller values as UTF-8 typed JSON with the flag clear', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    const value = { at: new Date(0), tags: new Set(['a']) }
    await store.set('small', value, { ttl: '1h' })
    const r = await rec('app:small')
    expect(r).toMatchObject({ v: 1, e: NOW + 36e5, c: 0 })
    expect(new TextDecoder().decode(r.d as Uint8Array)).toBe(
      '{"at":"\\u0000D0","tags":"\\u0000S[\\"a\\"]"}',
    )
    expect(await store.get('small')).toStrictEqual(value)
  })

  it('honours minSize', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: { minSize: 8 },
    })
    await store.set('a', '123456') // `"123456"`: 8 bytes
    await store.set('b', '12345')
    expect((await rec('app:a')).c).toBe(1)
    expect((await rec('app:b')).c).toBe(0)
    expect(await store.get('a')).toBe('123456')
    expect(await store.get('b')).toBe('12345')
  })

  it('writes uncompressed without CompressionStream', async () => {
    vi.stubGlobal('CompressionStream', undefined)
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    await store.set('big', big)
    const r = await rec('app:big')
    expect(r.c).toBe(0)
    expect(new TextDecoder().decode(r.d as Uint8Array)).toBe(bigJSON)
    expect(await store.get('big')).toStrictEqual(big)
  })

  it('reads a compressed record without DecompressionStream as corrupt', async () => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    await store.set('big', big)
    await store.set('small', 'x')
    vi.stubGlobal('DecompressionStream', undefined)
    const e = errors()
    const reader = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      onError: e.onError,
    })
    expect(await reader.get('big')).toBeUndefined()
    expect(await reader.has('big')).toBe(false)
    expect(e.codes()).toEqual(['corrupt', 'corrupt'])
    expect(e.seen[0]!.cause).toBeInstanceOf(Error)
    // The record stays in place; uncompressed records still read; keys() skips it silently.
    expect((await rec('app:big')).c).toBe(1)
    expect(await reader.get('small')).toBe('x')
    expect(await reader.keys()).toEqual(['small'])
    expect(e.codes()).toHaveLength(2)
  })

  it('reads mixed records in one namespace, whatever the option says', async () => {
    await putRaw('app:plain', { v: 1, d: new Uint8Array([1, 2]) })
    await putRaw('app:json', { v: 1, c: 0, d: new TextEncoder().encode('"\\u0000B7"') })
    await putRaw('app:zip', { v: 1, c: 1, d: deflateRawSync(bigJSON) })
    for (const compress of [false, true]) {
      const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress })
      expect(await store.get('plain')).toStrictEqual(new Uint8Array([1, 2]))
      expect(await store.get('json')).toBe(7n)
      expect(await store.get('zip')).toStrictEqual(big)
      expect((await store.keys()).sort()).toEqual(['json', 'plain', 'zip'])
    }
  })

  it('rewrites a record in the current mode on its next write', async () => {
    const plain = createAsyncStore<Record<string, unknown>>({ namespace: 'app' })
    await plain.set('big', big)
    expect((await rec('app:big')).c).toBeUndefined()
    const zipped = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    await zipped.update('big', (v) => v)
    expect((await rec('app:big')).c).toBe(1)
    await plain.set('big', big)
    expect(await rec('app:big')).toEqual({ v: 1, d: big })
  })

  it('reads damaged and unknown-flag records as corrupt', async () => {
    const e = errors()
    await putRaw('app:bad', { v: 1, c: 1, d: new Uint8Array([1, 2, 3]) })
    await putRaw('app:enc', { v: 1, c: 2, d: new Uint8Array([1]) })
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: true,
      onError: e.onError,
    })
    expect(await store.get('bad')).toBeUndefined()
    expect(await store.get('enc')).toBeUndefined()
    expect(e.codes()).toEqual(['corrupt', 'corrupt'])
  })

  it.each([
    ['Blob', new Blob(['x'])],
    ['ArrayBuffer', new ArrayBuffer(4)],
    ['Uint8Array', new Uint8Array(4)],
    ['Float64Array', new Float64Array(1)],
  ])('rejects a top-level %s with a TypeError', async (_, value) => {
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    await expect(store.set('bin', value)).rejects.toThrow(TypeError)
    await expect(store.update('bin', () => value)).rejects.toThrow(TypeError)
    expect(await raw('app:bin')).toBeUndefined()
  })

  it('uses a custom serialize and deserialize for values', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: { minSize: 4 },
      serialize: (v) => `#${(v as string[]).join(',')}`,
      deserialize: (s) => s.slice(1).split(','),
    })
    await store.set('short', ['a'])
    await store.set('long', ['a', 'b', 'c'])
    expect(new TextDecoder().decode((await rec('app:short')).d as Uint8Array)).toBe('#a')
    expect(inflateRawSync((await rec('app:long')).d as Uint8Array).toString()).toBe('#a,b,c')
    expect(await store.get('short')).toEqual(['a'])
    expect(await store.get('long')).toEqual(['a', 'b', 'c'])
  })

  it('ignores serialize without compress: values stay structured clones', async () => {
    const serialize = vi.fn<(v: unknown) => string>(String)
    const store = createAsyncStore<Record<string, unknown>>({ namespace: 'app', serialize })
    await store.set('d', new Date(0))
    expect(await rec('app:d')).toEqual({ v: 1, d: new Date(0) })
    expect(serialize).not.toHaveBeenCalled()
  })

  it('keeps expiry, LRU and versions readable in clear', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: true,
      onQuotaExceeded: 'evict-lru',
      version: 2,
    })
    await store.set('big', big, { ttl: 1000 })
    expect(await rec('app:big')).toMatchObject({ v: 2, e: NOW + 1000, a: NOW, c: 1 })
    expect(await store.get('big')).toStrictEqual(big)
    vi.setSystemTime(NOW + 1000)
    expect(await store.purgeExpired()).toBe(1)
    expect(await raw('app:big')).toBeUndefined()
  })

  it('refreshes the LRU access time without decoding again', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: true,
      onQuotaExceeded: 'evict-lru',
    })
    await store.set('big', big)
    const before = await rec('app:big')
    vi.setSystemTime(NOW + 61e3)
    expect(await store.get('big')).toStrictEqual(big)
    const after = await rec('app:big')
    expect(after).toEqual({ ...before, a: NOW + 61e3 })
  })

  it('decodes before migrating and encodes what migrate returns', async () => {
    const v1 = createAsyncStore<Record<string, unknown>>({ namespace: 'app', compress: true })
    await v1.set('big', big)
    const migrate = vi.fn<(old: unknown) => Record<string, unknown>>((old) => ({
      count: (old as { big: typeof big }).big.rows.length,
    }))
    const v2 = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      version: 2,
      compress: { minSize: 1 },
      migrate,
    })
    expect(await v2.get('count')).toBe(300)
    expect(migrate).toHaveBeenCalledWith({ big }, 1)
    expect(await rec('app:count')).toMatchObject({ v: 2, c: 1 })
    expect(await raw('app:big')).toBeUndefined()
  })

  it('works on the memory backend', async () => {
    const store = createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      backend: 'memory',
      compress: true,
    })
    await store.set('big', big)
    expect(await store.get('big')).toStrictEqual(big)
  })
})
