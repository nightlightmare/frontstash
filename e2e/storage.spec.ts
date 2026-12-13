import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
  }
}

// Real quota overflow (docs/spec.md §6.3): fill localStorage with ~5–10 MB until the browser refuses.

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
  await page.evaluate(() => localStorage.clear())
})

test.afterEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear())
})

type Fill = 'expired' | 'live' | 'lru'

/** Writes 256 KB `app:fill<i>` entries until the browser refuses; returns how many fit. */
async function fill(page: Page, kind: Fill): Promise<number> {
  return page.evaluate((mode) => {
    const chunk = 'x'.repeat(256 * 1024)
    // `expired`: already past their expiry; `lru`: last used at time `i`, so fill0 is the oldest.
    const meta = (i: number) => (mode === 'expired' ? '"e":1,' : mode === 'lru' ? `"a":${i},` : '')
    let i = 0
    for (; i < 200; i++) {
      try {
        localStorage.setItem(`app:fill${i}`, `{"v":1,${meta(i)}"d":"${chunk}"}`)
      } catch {
        return i
      }
    }
    throw new Error('quota never reached')
  }, kind)
}

test('evict-expired (default): expired entries make room, other keys stay', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('other:keep', '1'))
  const filled = await fill(page, 'expired')
  expect(filled).toBeGreaterThan(4)
  const result = await page.evaluate(() => {
    const codes: string[] = []
    const store = window.frontstash.createStore<Record<string, string>>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    const ok = store.set('big', 'y'.repeat(1024 * 1024))
    return {
      ok,
      codes,
      backend: store.backend,
      keys: store.keys(),
      other: localStorage.getItem('other:keep'),
    }
  })
  expect(result).toEqual({ ok: true, codes: [], backend: 'local', keys: ['big'], other: '1' })
})

test('evict-expired with nothing expired: set returns false and reports quota', async ({
  page,
}) => {
  const filled = await fill(page, 'live')
  const result = await page.evaluate(() => {
    const codes: string[] = []
    const store = window.frontstash.createStore<Record<string, string>>({
      namespace: 'app',
      onError: (e) => codes.push(e.code),
    })
    return { ok: store.set('big', 'y'.repeat(1024 * 1024)), codes, count: store.keys().length }
  })
  expect(result).toEqual({ ok: false, codes: ['quota'], count: filled })
})

test('evict-lru: the least recently used entries go first', async ({ page }) => {
  const filled = await fill(page, 'lru')
  const result = await page.evaluate(() => {
    const store = window.frontstash.createStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'evict-lru',
    })
    const ok = store.set('big', 'y'.repeat(1024 * 1024))
    return { ok, keys: store.keys() }
  })
  expect(result.ok).toBe(true)
  expect(result.keys).toContain('big')
  const left = result.keys.filter((k) => k !== 'big').map((k) => Number(k.slice(4)))
  // Only the oldest entries were evicted: the survivors are exactly the newest ones.
  expect(left.length).toBeLessThan(filled)
  expect(new Set(left)).toEqual(
    new Set(Array.from({ length: left.length }, (_, j) => filled - left.length + j)),
  )
})

test("'throw': set throws a StashError and evicts nothing", async ({ page }) => {
  const filled = await fill(page, 'expired')
  const result = await page.evaluate(() => {
    const store = window.frontstash.createStore<Record<string, string>>({
      namespace: 'app',
      onQuotaExceeded: 'throw',
    })
    try {
      store.set('big', 'y'.repeat(1024 * 1024))
      return { thrown: null, left: localStorage.length }
    } catch (err) {
      const e = err as InstanceType<typeof window.frontstash.StashError>
      return { thrown: [e.name, e.code], left: localStorage.length }
    }
  })
  expect(result).toEqual({ thrown: ['StashError', 'quota'], left: filled })
})
