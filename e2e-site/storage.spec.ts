// The storage page's demo (docs/design/promo.md Q16, Q31) in Chromium.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { BASE } from '../site/pages.mjs'

const URL_EN = `${BASE}storage/`
const URL_RU = `${BASE}ru/storage/`

/** axe violations of impact `serious` or `critical` in the demo, in the given colour scheme. */
async function violations(page: Page, colorScheme: 'light' | 'dark'): Promise<string[]> {
  await page.emulateMedia({ colorScheme })
  const { violations: found } = await new AxeBuilder({ page }).include('#demo').analyze()
  return found
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${colorScheme} ${v.id}`)
}

/** Serious axe violations in light and then dark. */
const seriousViolations = async (page: Page): Promise<string[]> => [
  ...(await violations(page, 'light')),
  ...(await violations(page, 'dark')),
]

/** Fails the test on console errors and uncaught exceptions. */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

const localKeys = (page: Page): Promise<string[]> =>
  // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array; toSorted is not in ES2022
  page.evaluate(() => Object.keys(localStorage).sort())

test('the draft survives a reload', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(URL_EN)
  await page.getByLabel('Title').fill('Quarterly report')
  await page.getByLabel('Text').fill('Numbers first,\nthen the story.')
  await page.locator('#reload-page').click()
  await page.waitForLoadState()
  await expect(page.locator('#draft-title')).toHaveValue('Quarterly report')
  await expect(page.locator('#draft-body')).toHaveValue('Numbers first,\nthen the story.')
  await page.reload()
  await expect(page.locator('#draft-title')).toHaveValue('Quarterly report')
  expect(await localKeys(page)).toEqual(['frontstash-demo:draft'])
  expect(errors).toEqual([])
})

test('the TTL key counts down and expires', async ({ page }) => {
  await page.clock.install()
  await page.goto(URL_EN)
  const status = page.locator('#ttl-status')
  await expect(status).toHaveText('No key with a TTL saved.')
  await page.locator('#ttl-save').click()
  await expect(status).toHaveText('The key expires in 30 s.')
  await page.clock.runFor(10_000)
  await expect(status).toHaveText('The key expires in 20 s.')
  await page.clock.runFor(21_000)
  await expect(status).toContainText('Expired')
  expect(await localKeys(page)).toEqual([])
})

test('the migration panel upgrades v1 data to v2', async ({ page }) => {
  await page.goto(URL_EN)
  await expect(page.locator('#migration-before')).toHaveText('(nothing stored)')
  await page.locator('#migration-write').click()
  await expect(page.locator('#migration-before')).toHaveText(
    '{"v":1,"d":{"name":"Ada King Lovelace"}}',
  )
  await page.locator('#migration-open').click()
  await expect(page.locator('#migration-after')).toHaveText(
    '{"v":2,"d":{"first":"Ada","last":"King Lovelace"}}',
  )
  const value = JSON.parse((await page.locator('#migration-value').textContent())!)
  expect(value).toEqual({ first: 'Ada', last: 'King Lovelace' })
})

test('the quota panel evicts, reports quota and falls back to memory', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(URL_EN)
  const log = page.locator('#quota-log')

  await page.locator('#quota-full').click()
  await expect(log).toContainText("store.set('report', 'y'.repeat(2000)) → false")
  await expect(log).toContainText("onError(StashError('quota'))")

  await page.locator('#quota-expired').click()
  await expect(log).toContainText("store.set('report', 'y'.repeat(2000)) → true")
  await expect(log).toContainText('Removed to make room: first, second, third')

  await page.locator('#quota-lru').click()
  await expect(log).toContainText("onQuotaExceeded: 'evict-lru'")
  await expect(log).toContainText('Removed to make room: first\n')

  await expect(page.locator('#local-available')).toContainText("isStorageAvailable('local') → true")
  await page.locator('#fallback-run').click()
  const fallback = page.locator('#fallback-log')
  await expect(fallback).toContainText("isStorageAvailable('session') → false")
  await expect(fallback).toContainText("onError(StashError('unavailable'))")
  await expect(fallback).toContainText("store.backend → 'memory'")

  // The fake quota never reaches the real storage.
  expect(await localKeys(page)).toEqual([])
  expect(errors).toEqual([])
})

test('two tabs see each other’s writes as other-tab', async ({ context }) => {
  const one = await context.newPage()
  const two = await context.newPage()
  await one.goto(URL_EN)
  await two.goto(URL_EN)
  await expect(one.locator('#sync-open')).toHaveAttribute('target', '_blank')

  await one.getByLabel('Message').fill('hello from one')
  await one.locator('#sync-save').click()
  await expect(one.locator('#sync-log li').first()).toHaveText(`"hello from one", source: 'local'`)
  await expect(two.locator('#sync-log li').first()).toHaveText(
    `"hello from one", source: 'other-tab'`,
  )

  await two.getByLabel('Message').fill('hi from two')
  await two.locator('#sync-save').click()
  await expect(one.locator('#sync-log li').first()).toHaveText(`"hi from two", source: 'other-tab'`)
})

test('the Blob survives a reload; its encrypted copy does not', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(URL_EN)
  const status = page.locator('#blob-status')
  const secret = page.locator('#secret-status')
  await expect(status).toHaveText('No Blob stored yet.')
  await page.getByLabel('Also save an encrypted copy of its first line').check()
  await page.locator('#blob-save').click()
  await expect(status).toContainText('Read back: a Blob of ')
  await expect(status).toContainText('text/csv')
  await expect(secret).toContainText('Encrypted copy read back with this visit’s key')
  const before = await status.textContent()

  await page.reload()
  await expect(status).toHaveText(before!)
  await expect(secret).toContainText('reads as corrupt')
  expect(errors).toEqual([])
})

test('Clear demo data removes only the demo’s keys and database', async ({ page }) => {
  await page.goto(URL_EN)
  // Another project site on the same origin (llmmend's playground).
  await page.evaluate(() => {
    localStorage.setItem('llmmend:playground', '{"v":1,"d":"keep me"}')
    localStorage.setItem('frontstash:settings', 'not the demo either')
  })
  await page.getByLabel('Title').fill('draft')
  await page.locator('#migration-write').click()
  await page.getByLabel('Message').fill('hi')
  await page.locator('#sync-save').click()
  await page.locator('#blob-save').click()
  await expect(page.locator('#blob-status')).toContainText('Read back')
  expect(await localKeys(page)).toEqual([
    'frontstash-demo-migration:profile',
    'frontstash-demo-sync:message',
    'frontstash-demo:draft',
    'frontstash:settings',
    'llmmend:playground',
  ])
  const databases = (): Promise<string[]> =>
    page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? ''))
  expect(await databases()).toContain('frontstash-demo')

  await page.locator('#clear-demo').click()
  await expect(page.locator('#clear-status')).toContainText('Removed every')
  expect(await localKeys(page)).toEqual(['frontstash:settings', 'llmmend:playground'])
  expect(await page.evaluate(() => localStorage.getItem('llmmend:playground'))).toBe(
    '{"v":1,"d":"keep me"}',
  )
  expect(await databases()).not.toContain('frontstash-demo')
  await expect(page.locator('#draft-title')).toHaveValue('')
  await expect(page.locator('#blob-status')).toHaveText('No Blob stored yet.')
})

for (const url of [URL_EN, URL_RU]) {
  test(`axe passes on ${url} with every panel filled`, async ({ page }) => {
    const errors = watchErrors(page)
    await page.goto(url)
    await page.locator('#draft-title').fill('draft')
    await page.locator('#ttl-save').click()
    await page.locator('#migration-write').click()
    await page.locator('#migration-open').click()
    await page.locator('#quota-full').click()
    await page.locator('#fallback-run').click()
    await page.locator('#sync-message').fill('hi')
    await page.locator('#sync-save').click()
    await page.locator('#blob-encrypt').check()
    await page.locator('#blob-save').click()
    await expect(page.locator('#secret-status')).not.toBeEmpty()
    expect(await seriousViolations(page)).toEqual([])
    expect(errors).toEqual([])
  })
}
