/// <reference types="node" />
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'

// Real-browser download checks (docs/spec.md §6.3). Run with `pnpm test:e2e` (builds first).
// `PORT` (default 4173) is read by `e2e/server.mjs` too, so parallel checkouts can run side by side.
const origin = `http://localhost:${process.env.PORT ?? 4173}`
const config: PlaywrightTestConfig = defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: origin, acceptDownloads: true },
  webServer: {
    command: 'node e2e/server.mjs',
    url: `${origin}/e2e/fixture.html`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})

export default config
