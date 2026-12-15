import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
    seen: [unknown, string][]
  }
}

// createAsyncStore on real IndexedDB (docs/spec.md §6.3, ADR 17). Every test gets a fresh context,
// so every test starts with an empty database.

async function open(page: Page): Promise<void> {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
}

test('values persist across a reload', async ({ page }) => {
  await open(page)
  const written = await page.evaluate(async () => {
    const codes: string[] = []
    const store = window.frontstash.createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    const ok = await store.set('v', {
      at: new Date(Date.UTC(2026, 11, 14)),
      m: new Map([[1n, new Set(['x'])]]),
    })
    await store.update('n', (n) => ((n as number | undefined) ?? 0) + 1)
    return { ok, codes, backend: await store.backend }
  })
  expect(written).toEqual({ ok: true, codes: [], backend: 'indexeddb' })

  await page.reload()
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
  const read = await page.evaluate(async () => {
    const store = window.frontstash.createAsyncStore<Record<string, unknown>>({ namespace: 'app' })
    const v = (await store.get('v')) as { at: Date; m: Map<bigint, Set<string>> }
    return {
      at: v.at.toISOString(),
      m: [...v.m].map(([k, s]) => [String(k), [...s]]),
      n: await store.get('n'),
      keys: (await store.keys()).sort(),
    }
  })
  expect(read).toEqual({
    at: '2026-12-14T00:00:00.000Z',
    m: [['1', ['x']]],
    n: 1,
    keys: ['n', 'v'],
  })
})

test('a Blob is stored natively', async ({ page, browserName }) => {
  // Playwright's WebKit contexts are ephemeral, and ephemeral WebKit IndexedDB cannot hold a Blob.
  test.skip(browserName === 'webkit', 'Blob in ephemeral WebKit IndexedDB')
  await open(page)
  await page.evaluate(async () => {
    const store = window.frontstash.createAsyncStore<{ file: Blob }>({ namespace: 'app' })
    await store.set('file', new Blob(['Привет, ', new Uint8Array([0, 255])], { type: 'x/bin' }))
  })
  await page.reload()
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
  const out = await page.evaluate(async () => {
    const store = window.frontstash.createAsyncStore<{ file: Blob }>({ namespace: 'app' })
    const blob = (await store.get('file'))!
    return {
      isBlob: blob instanceof Blob,
      type: blob.type,
      bytes: [...new Uint8Array(await blob.arrayBuffer())],
    }
  })
  expect(out).toEqual({
    isBlob: true,
    type: 'x/bin',
    bytes: [...Buffer.from('Привет, '), 0, 255],
  })
})

test('a value that cannot be cloned rejects with DataCloneError', async ({ page }) => {
  await open(page)
  const name = await page.evaluate(async () => {
    const store = window.frontstash.createAsyncStore<{ f: unknown }>({ namespace: 'app' })
    return store
      .set('f', () => 1)
      .then(
        () => 'resolved',
        (err: Error) => err.name,
      )
  })
  expect(name).toBe('DataCloneError')
})

/** Subscribes to `key` of the `app` async store in that tab, recording calls in `window.seen`. */
async function subscribe(page: Page, key: string): Promise<void> {
  await page.evaluate(async (k) => {
    window.seen = []
    const store = window.frontstash.createAsyncStore<Record<string, unknown>>({ namespace: 'app' })
    store.subscribe(k, (value, source) => window.seen.push([value, source]))
    // The subscription is live once the backend is known.
    await store.backend
  }, key)
}

const seen = (page: Page) => page.evaluate(() => window.seen)

test('two tabs stay in sync through BroadcastChannel', async ({ context }) => {
  const a = await context.newPage()
  const b = await context.newPage()
  await open(a)
  await open(b)
  await subscribe(a, 'theme')
  await subscribe(b, 'theme')

  await a.evaluate(async () => {
    await window.frontstash
      .createAsyncStore<{ theme: string }>({ namespace: 'app' })
      .set('theme', 'dark')
  })
  await expect.poll(() => seen(b)).toEqual([['dark', 'other-tab']])
  await expect.poll(() => seen(a)).toEqual([['dark', 'local']])

  await b.evaluate(async () => {
    await window.frontstash.createAsyncStore<{ theme: string }>({ namespace: 'app' }).clear()
  })
  await expect
    .poll(() => seen(a))
    .toEqual([
      ['dark', 'local'],
      [undefined, 'other-tab'],
    ])
  await expect
    .poll(() => seen(b))
    .toEqual([
      ['dark', 'other-tab'],
      [undefined, 'local'],
    ])
})

test('concurrent updates from two tabs lose nothing (Web Locks)', async ({ context }) => {
  const a = await context.newPage()
  const b = await context.newPage()
  await open(a)
  await open(b)
  const bump = (page: Page) =>
    page.evaluate(async () => {
      const store = window.frontstash.createAsyncStore<{ n: number }>({ namespace: 'app' })
      await Promise.all(Array.from({ length: 25 }, () => store.update('n', (n) => (n ?? 0) + 1)))
    })
  await Promise.all([bump(a), bump(b)])
  const n = await a.evaluate(() =>
    window.frontstash.createAsyncStore<{ n: number }>({ namespace: 'app' }).get('n'),
  )
  expect(n).toBe(50)
})

test('works in an ephemeral WebKit context (private mode approximation)', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'webkit', 'WebKit only')
  const context = await browser.newContext()
  const page = await context.newPage()
  await open(page)
  const result = await page.evaluate(async () => {
    const codes: string[] = []
    const store = window.frontstash.createAsyncStore<{ theme: string }>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    const ok = await store.set('theme', 'dark')
    return { ok, value: await store.get('theme'), backend: await store.backend, codes }
  })
  // IndexedDB works in WebKit's ephemeral sessions; if it ever does not, the memory fallback must.
  expect(result.ok).toBe(true)
  expect(result.value).toBe('dark')
  expect(result.codes).toEqual(result.backend === 'memory' ? ['unavailable'] : [])
  await context.close()
})

test('a large compressible value is stored compressed (ADR 18)', async ({ page }) => {
  await open(page)
  const out = await page.evaluate(async () => {
    const store = window.frontstash.createAsyncStore<{ log: string[] }>({
      namespace: 'app',
      compress: true,
    })
    const log = Array.from({ length: 20_000 }, (_, i) => `event ${i % 100}: ok`.padEnd(48, '.'))
    const json = JSON.stringify(log)
    await store.set('log', log)
    // The raw record, read through a separate connection.
    const record = await new Promise<{ c?: number; d: Uint8Array }>((resolve, reject) => {
      const r = indexedDB.open('frontstash', 1)
      r.onerror = () => reject(r.error)
      r.onsuccess = () => {
        const get = r.result.transaction('kv').objectStore('kv').get('app:log')
        get.onsuccess = () => {
          r.result.close()
          resolve(get.result)
        }
      }
    })
    const back = await store.get('log')
    return {
      jsonBytes: new TextEncoder().encode(json).length,
      storedBytes: record.d.byteLength,
      isBytes: record.d instanceof Uint8Array,
      flags: record.c,
      same: JSON.stringify(back) === json,
    }
  })
  expect(out.jsonBytes).toBeGreaterThan(1_000_000)
  expect(out).toMatchObject({ isBytes: true, flags: 1, same: true })
  expect(out.storedBytes * 20).toBeLessThan(out.jsonBytes)
})

test('a non-extractable AES-GCM key round-trips values in IndexedDB (ADR 18)', async ({ page }) => {
  await open(page)
  // The README recipe: a generated key, kept as a CryptoKey in its own database.
  const written = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('app-keys', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('keys')
      r.onerror = () => reject(r.error)
      r.onsuccess = () => resolve(r.result)
    })
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    await new Promise((resolve, reject) => {
      const t = db.transaction('keys', 'readwrite')
      t.objectStore('keys').put(key, 'main')
      t.oncomplete = resolve
      t.onerror = () => reject(t.error)
    })
    db.close()
    const codes: string[] = []
    const store = window.frontstash.createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      compress: { minSize: 64 },
      encrypt: { key },
      onError: (e) => codes.push(e.code),
    })
    const ok = [
      await store.set('small', { at: new Date(Date.UTC(2026, 11, 15)), n: 1n }),
      await store.set('big', 'secret '.repeat(200)),
    ]
    const record = await new Promise<{ c: number; d: Uint8Array }>((resolve, reject) => {
      const r = indexedDB.open('frontstash', 1)
      r.onerror = () => reject(r.error)
      r.onsuccess = () => {
        const get = r.result.transaction('kv').objectStore('kv').get('app:big')
        get.onsuccess = () => {
          r.result.close()
          resolve(get.result)
        }
      }
    })
    return {
      ok,
      codes,
      extractable: key.extractable,
      flags: record.c,
      leaks: new TextDecoder().decode(record.d).includes('secret'),
    }
  })
  expect(written).toEqual({
    ok: [true, true],
    codes: [],
    extractable: false,
    flags: 3,
    leaks: false,
  })

  await page.reload()
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
  const read = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('app-keys', 1)
      r.onerror = () => reject(r.error)
      r.onsuccess = () => resolve(r.result)
    })
    const key = await new Promise<CryptoKey>((resolve, reject) => {
      const get = db.transaction('keys').objectStore('keys').get('main')
      get.onsuccess = () => resolve(get.result)
      get.onerror = () => reject(get.error)
    })
    db.close()
    const codes: string[] = []
    const store = window.frontstash.createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: { key: async () => key },
      onError: (e) => codes.push(e.code),
    })
    const small = (await store.get('small')) as { at: Date; n: bigint }
    const wrong = window.frontstash.createAsyncStore<Record<string, unknown>>({
      namespace: 'app',
      encrypt: {
        key: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
          'encrypt',
          'decrypt',
        ]),
      },
      onError: (e) => codes.push(e.code),
    })
    return {
      at: small.at.toISOString(),
      n: String(small.n),
      big: ((await store.get('big')) as string).length,
      wrong: await wrong.get('big'),
      codes,
    }
  })
  expect(read).toEqual({
    at: '2026-12-15T00:00:00.000Z',
    n: '1',
    big: 1400,
    wrong: undefined,
    codes: ['corrupt'],
  })
})
