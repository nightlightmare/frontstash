// Runtime smoke test against the built `dist`, without a test framework.
// Runs on every supported runtime (Node 20+, Bun, Deno): `node scripts/smoke.mjs`.
// There is no DOM here, so it also checks that every subpath is SSR-safe.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const csv = (m) => {
  assert.equal(m.toCSV([{ a: '=1', b: 2 }], { locale: 'en-US' }), "﻿a,b\r\n'=1,2")
  assert.equal(m.escapeCsvCell('a,b', { delimiter: ',' }), '"a,b"')
  assert.equal(typeof m.toCSVStream, 'function')
  // A windows-1251 file from 1C: "Имя;Сумма\r\nЁжик;1,5" (needs a full-ICU TextDecoder).
  const cp1251 = Uint8Array.of(
    0xc8,
    0xec,
    0xff,
    0x3b,
    0xd1,
    0xf3,
    0xec,
    0xec,
    0xe0,
    0x0d,
    0x0a,
    0xa8,
    0xe6,
    0xe8,
    0xea,
    0x3b,
    0x31,
    0x2c,
    0x35,
  )
  assert.deepEqual(m.parseCSV(cp1251), {
    rows: [{ Имя: 'Ёжик', Сумма: '1,5' }],
    headers: ['Имя', 'Сумма'],
    delimiter: ';',
    encoding: 'windows-1251',
  })
  assert.deepEqual(m.parseCSV('a,b\n1,2', { header: false }).rows, [
    ['a', 'b'],
    ['1', '2'],
  ])
}
const download = async (m) => {
  assert.equal(m.sanitizeFilename('CON.txt'), '_CON.txt')
  // Stage 2: toZip works in any runtime (stored when deflate-raw is missing).
  const zip = await m.toZip([{ name: '../a.txt', data: 'a'.repeat(100), lastModified: 0 }])
  const bytes = new Uint8Array(await zip.arrayBuffer())
  assert.deepEqual([...bytes.subarray(0, 4)], [0x50, 0x4b, 3, 4])
  assert.equal(new TextDecoder().decode(bytes.subarray(30, 35)), 'a.txt')
  // No DOM: downloads are no-ops and must not throw.
  // The warning is synchronous; the clipboard result is awaited after console.warn is restored.
  const warn = console.warn
  console.warn = () => {}
  let copied
  try {
    m.downloadFile('x', 'a.txt')
    m.downloadURL('/a')
    assert.equal(await m.downloadZip([], 'a.zip'), undefined)
    assert.equal(await m.saveStream(new ReadableStream(), 'a.csv'), 'unsupported')
    copied = m.copyToClipboard('x')
  } finally {
    console.warn = warn
  }
  assert.equal(await copied, false)
}

const xlsx = async (m) => {
  // Stage 2: toXLSX works in any runtime (stored when deflate-raw is missing).
  const book = await m.toXLSX([{ a: 'x', n: 1.5, d: new Date(0) }], { timeZone: 'UTC' })
  assert.equal(book.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  const bytes = new Uint8Array(await book.arrayBuffer())
  assert.deepEqual([...bytes.subarray(0, 4)], [0x50, 0x4b, 3, 4])
  assert.equal(new TextDecoder().decode(bytes.subarray(30, 49)), '[Content_Types].xml')
  await assert.rejects(m.toXLSX([{ a: 'x'.repeat(32768) }]), RangeError)
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await m.downloadXLSX([], 'a.xlsx'), undefined)
  } finally {
    console.warn = warn
  }
}

const migrate = (old) => ({ n: old.n + 1 })

const storage = async (m) => {
  // No window here: storage is unavailable and stores fall back to memory.
  assert.equal(m.isStorageAvailable('local'), false)
  const store = m.createStore({ namespace: 'smoke' })
  assert.equal(store.set('a', { b: [1] }, { ttl: '1h' }), true)
  assert.deepEqual(store.get('a'), { b: [1] })
  assert.deepEqual(store.keys(), ['a'])
  assert.equal(store.backend, 'memory')
  store.clear()
  assert.equal(store.has('a'), false)
  // v0.3: typed serializer, subscribe (local bus only, no window), migrations.
  const at = new Date(0)
  const seen = []
  const off = store.subscribe('t', (value, source) => seen.push([value, source]))
  store.set('t', { at, m: new Map([[1n, new Set([undefined])]]) })
  off()
  store.set('t', 1)
  assert.deepEqual(seen, [[{ at, m: new Map([[1n, new Set([undefined])]]) }, 'local']])
  const data = new Map([['mig:n', '{"v":1,"d":1}']])
  const backend = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
  const v2 = m.createStore({ namespace: 'mig', backend, version: 2, migrate })
  assert.equal(v2.get('n'), 2)
  assert.equal(data.get('mig:n'), '{"v":2,"d":2}')
  // Stage 2: a server-side store reads a Cookie header and cannot write it.
  const cookie = 'a=1; ck%3At=%7B%22v%22%3A1%2C%22d%22%3A%22dark%22%7D'
  const ck = m.createStore({ namespace: 'ck', backend: m.cookieStorage({ cookie }) })
  assert.equal(ck.get('t'), 'dark')
  assert.equal(ck.set('t', 'light'), false)
  assert.equal(m.cookieStorage().length, 0)
  // Stage 2: no IndexedDB on the server, so the async store runs on structured clones in memory.
  const codes = []
  const db = m.createAsyncStore({ namespace: 'smoke', onError: (e) => codes.push(e.code) })
  assert.equal(await db.set('a', { at, m: new Map([[1n, 1]]) }, { ttl: '1h' }), true)
  assert.deepEqual(await db.get('a'), { at, m: new Map([[1n, 1]]) })
  assert.equal(await db.update('n', (n = 0) => n + 1), true)
  assert.deepEqual(new Set(await db.keys()), new Set(['a', 'n']))
  assert.equal(await db.backend, 'memory')
  assert.deepEqual(codes, ['unavailable'])
}

// One check per subpath; keep in sync with `exports`.
const checks = {
  '.': async (m) => {
    csv(m)
    await download(m)
    await storage(m)
    assert.equal(new m.StashError('quota', 'full').code, 'quota')
    // frontstash/xlsx is not re-exported from the root (ADR 22).
    assert.equal(m.toXLSX, undefined)
  },
  './storage': storage,
  './csv': csv,
  './download': download,
  './xlsx': xlsx,
}

const targets = Object.entries(pkg.exports).filter(([subpath]) => subpath !== './package.json')
const loaded = await Promise.all(
  targets.map(([, target]) => import(new URL(`../${target.import.default}`, import.meta.url).href)),
)
for (const [i, [subpath, target]] of targets.entries()) {
  const check = checks[subpath]
  assert.ok(check, `no smoke check for "${subpath}"`)
  // oxlint-disable-next-line no-await-in-loop -- checks share console.warn, so run them in order
  await check(loaded[i])
  // oxlint-disable-next-line no-await-in-loop
  await check(require(`../${target.require.default}`))
}

console.log(`smoke ok: ${Object.keys(checks).join(', ')}`)
