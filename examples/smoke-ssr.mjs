// SSR smoke test for the framework examples (docs/spec.md §6.5, ADR 15).
//   node examples/smoke-ssr.mjs examples/nextjs
// Starts the built example with `pnpm start` on a free port, fetches `/` and checks that the
// server-rendered HTML contains what frontstash produced on the server.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'

/** What every example renders on the server, after HTML entities are decoded. */
export const MARKERS = [
  // createStore() without window: memory fallback, set/get works.
  '<span data-testid="backend">memory</span>',
  '<span data-testid="stored">42</span>',
  // toCSV() in ru-RU: `;`, decimal comma, injection guard.
  "Иван;1,5;'=SUM(A1:A2)",
  // downloadCSV() is a no-op on the server instead of throwing.
  '<span data-testid="download">noop</span>',
  // A client component rendered on the server reads the server snapshot.
  '<span data-testid="theme">light</span>',
]

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export const decode = (html) =>
  html
    .replace(/<!--.*?-->/gs, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => entities[n])

/** Markers missing from the page; empty when SSR worked. */
export const missingMarkers = (html) => {
  const text = decode(html)
  return MARKERS.filter((m) => !text.includes(m))
}

const freePort = () =>
  new Promise((ok, fail) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
    s.on('error', fail)
  })

const fetchWhenUp = async (url, child, ms = 60_000) => {
  const until = Date.now() + ms
  // Polling is sequential by design.
  // oxlint-disable no-await-in-loop
  for (;;) {
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`)
    try {
      return await fetch(url)
    } catch (e) {
      if (Date.now() > until) throw e
      await new Promise((r) => setTimeout(r, 500))
    }
  }
}

const main = async (dir) => {
  const port = await freePort()
  const child = spawn('pnpm', ['start'], {
    cwd: dir,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'production' },
    stdio: 'inherit',
    detached: true,
  })
  try {
    const res = await fetchWhenUp(`http://127.0.0.1:${port}/`, child)
    const html = await res.text()
    assert.equal(res.status, 200, html)
    const missing = missingMarkers(html)
    assert.deepEqual(missing, [], `missing in SSR HTML of ${dir}:\n${html}`)
    console.log(`✓ ${dir}: SSR rendered all ${MARKERS.length} markers`)
  } finally {
    // Kill the whole group: `pnpm start` spawns the real server as a child.
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {}
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2]
  if (!dir) throw new Error('usage: node examples/smoke-ssr.mjs <example dir>')
  await main(dir)
}
