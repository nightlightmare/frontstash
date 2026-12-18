/// <reference types="node" />
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'

// Smoke test of the built demo site (docs/design/promo.md Q41), Chromium only: the library's
// cross-browser coverage is `pnpm test:e2e`. Run with `pnpm test:site` (builds the site first).
// `SITE_PORT` (default 4174) lets parallel checkouts run side by side.
const port = Number(process.env.SITE_PORT ?? 4174)
const origin = `http://localhost:${port}`
const config: PlaywrightTestConfig = defineConfig({
  testDir: 'e2e-site',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: origin },
  webServer: {
    command: `pnpm site:preview --port ${port} --strictPort`,
    url: `${origin}/frontstash/`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})

export default config
