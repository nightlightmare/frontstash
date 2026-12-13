/// <reference types="node" />
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'

// Real-browser download checks (docs/spec.md §6.3). Run with `pnpm test:e2e` (builds first).
const config: PlaywrightTestConfig = defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173', acceptDownloads: true },
  webServer: {
    command: 'node e2e/server.mjs',
    url: 'http://localhost:4173/e2e/fixture.html',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})

export default config
