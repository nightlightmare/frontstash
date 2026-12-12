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

// One check per subpath; keep in sync with `exports`.
const checks = {
  '.': (m) => {
    csv(m)
    download(m)
    assert.equal(new m.StashError('quota', 'full').code, 'quota')
  },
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
