// Minimal static server for the Playwright fixture: serves the repo root (dist/ and e2e/).
// `/e2e/cookie?ns=<namespace>` answers with the values a server-side store reads from the request's
// `Cookie` header (cookieStorage snapshot, ADR 19).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain' }
const port = Number(process.env.PORT ?? 4173)

createServer(async (req, res) => {
  if (req.url?.startsWith('/e2e/cookie?')) {
    const { cookieStorage, createStore } = await import('../dist/index.js')
    const namespace = new URL(req.url, 'http://x').searchParams.get('ns')
    const codes = []
    const store = createStore({
      namespace,
      backend: cookieStorage({ cookie: req.headers.cookie ?? '' }),
      onError: (e) => codes.push(e.code),
    })
    const values = Object.fromEntries(store.keys().map((k) => [k, store.get(k)]))
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ values, codes }))
  }
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname))
  if (!path.startsWith('/dist/') && !path.startsWith('/e2e/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(port, () => console.log(`e2e server on http://localhost:${port}`))
