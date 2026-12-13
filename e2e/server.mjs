// Minimal static server for the Playwright fixture: serves the repo root (dist/ and e2e/).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain' }
const port = Number(process.env.PORT ?? 4173)

createServer(async (req, res) => {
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
