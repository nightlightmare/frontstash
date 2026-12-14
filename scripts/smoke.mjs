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
}
const download = (m) => {
  assert.equal(m.sanitizeFilename('CON.txt'), '_CON.txt')
  // No DOM: downloads are no-ops and must not throw.
  const warn = console.warn
  console.warn = () => {}
  try {
    m.downloadFile('x', 'a.txt')
    m.downloadURL('/a')
  } finally {
    console.warn = warn
  }
}

const migrate = (old) => ({ n: old.n + 1 })

const storage = (m) => {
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
}

// One check per subpath; keep in sync with `exports`.
const checks = {
  '.': (m) => {
    csv(m)
    download(m)
    storage(m)
    assert.equal(new m.StashError('quota', 'full').code, 'quota')
  },
  './storage': storage,
  './csv': csv,
  './download': download,
}

const targets = Object.entries(pkg.exports).filter(([subpath]) => subpath !== './package.json')
const loaded = await Promise.all(
  targets.map(([, target]) => import(new URL(`../${target.import.default}`, import.meta.url).href)),
)
targets.forEach(([subpath, target], i) => {
  const check = checks[subpath]
  assert.ok(check, `no smoke check for "${subpath}"`)
  check(loaded[i])
  check(require(`../${target.require.default}`))
})

console.log(`smoke ok: ${Object.keys(checks).join(', ')}`)
