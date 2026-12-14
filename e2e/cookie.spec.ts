import { expect, test } from '@playwright/test'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
  }
}

// cookieStorage with real cookies (docs/spec.md §6.3, ADR 19): the browser store writes, the
// request carries the cookies, and a snapshot store on the server reads the same typed values.

test.beforeEach(async ({ page, context }) => {
  await context.clearCookies()
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
})

test('the server reads what the browser store wrote', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { cookieStorage, createStore } = window.frontstash
    const store = createStore<{ theme: string; prefs: { tags: string[] } }>({
      namespace: 'app',
      backend: cookieStorage(),
    })
    const ok = [
      store.set('theme', 'dark', { ttl: '1h' }),
      store.set('prefs', { tags: ['a b', 'é; =,"%'] }),
    ]
    document.cookie = 'other=1; path=/'
    const server = await (await fetch('/e2e/cookie?ns=app')).json()
    return { ok, local: [store.get('theme'), store.get('prefs')], server }
  })
  expect(result).toEqual({
    ok: [true, true],
    local: ['dark', { tags: ['a b', 'é; =,"%'] }],
    server: { values: { theme: 'dark', prefs: { tags: ['a b', 'é; =,"%'] } }, codes: [] },
  })
})

test('a cookie the browser drops: set returns false with quota', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { cookieStorage, createStore } = window.frontstash
    const codes: string[] = []
    const store = createStore<{ small: string; big: string }>({
      namespace: 'app',
      backend: cookieStorage(),
      onError: (e) => codes.push(e.code),
    })
    const ok = [store.set('small', 'x'), store.set('big', 'y'.repeat(5000))]
    return { ok, codes, keys: store.keys() }
  })
  expect(result).toEqual({ ok: [true, false], codes: ['quota'], keys: ['small'] })
})

test('remove and clear delete the cookies', async ({ page, context }) => {
  await page.evaluate(() => {
    const { cookieStorage, createStore } = window.frontstash
    const store = createStore<Record<string, number>>({
      namespace: 'app',
      backend: cookieStorage(),
    })
    store.set('a', 1)
    store.set('b', 2)
    store.set('c', 3)
    store.remove('a')
    store.clear()
  })
  expect(await context.cookies()).toEqual([])
})
