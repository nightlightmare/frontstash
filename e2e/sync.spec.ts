import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
    seen: [unknown, string][]
  }
}

// Two-tab sync through the real `storage` event (docs/spec.md §6.3).

async function open(page: Page): Promise<void> {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
}

/** Subscribes to `key` of the `app` store in that tab and records every call in `window.seen`. */
async function subscribe(page: Page, key: string): Promise<void> {
  await page.evaluate((k) => {
    window.seen = []
    const store = window.frontstash.createStore<Record<string, unknown>>({ namespace: 'app' })
    store.subscribe(k, (value, source) => {
      window.seen.push([value instanceof Date ? value.toISOString() : value, source])
    })
  }, key)
}

const seen = (page: Page) => page.evaluate(() => window.seen)

test('a write in one tab reaches subscribers in both tabs', async ({ context }) => {
  const a = await context.newPage()
  const b = await context.newPage()
  await open(a)
  await open(b)
  await a.evaluate(() => localStorage.clear())
  await subscribe(a, 'theme')
  await subscribe(b, 'theme')

  await a.evaluate(() => {
    window.frontstash.createStore<{ theme: string }>({ namespace: 'app' }).set('theme', 'dark')
  })
  await expect.poll(() => seen(b)).toEqual([['dark', 'other-tab']])
  expect(await seen(a)).toEqual([['dark', 'local']])

  await b.evaluate(() => {
    window.frontstash.createStore<{ theme: string }>({ namespace: 'app' }).remove('theme')
  })
  await expect
    .poll(() => seen(a))
    .toEqual([
      ['dark', 'local'],
      [undefined, 'other-tab'],
    ])
  expect(await seen(b)).toEqual([
    ['dark', 'other-tab'],
    [undefined, 'local'],
  ])
})

test('typed values cross tabs intact', async ({ context }) => {
  const a = await context.newPage()
  const b = await context.newPage()
  await open(a)
  await open(b)
  await subscribe(b, 'at')
  await a.evaluate(() => {
    window.frontstash
      .createStore<{ at: Date }>({ namespace: 'app' })
      .set('at', new Date(Date.UTC(2026, 11, 13)))
  })
  await expect.poll(() => seen(b)).toEqual([['2026-12-13T00:00:00.000Z', 'other-tab']])
})

test('clear() in another tab notifies subscribers', async ({ context }) => {
  const a = await context.newPage()
  const b = await context.newPage()
  await open(a)
  await open(b)
  await a.evaluate(() => {
    window.frontstash.createStore<{ theme: string }>({ namespace: 'app' }).set('theme', 'dark')
  })
  await subscribe(b, 'theme')
  await a.evaluate(() => localStorage.clear())
  await expect.poll(() => seen(b)).toEqual([[undefined, 'other-tab']])
})
