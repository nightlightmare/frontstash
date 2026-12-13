import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const config = {
  // The repo root has its own lockfile; this example is a standalone project.
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
}

export default config
