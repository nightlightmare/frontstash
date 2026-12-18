import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { BASE, pageList } from '../site/pages.mjs'

/** axe violations of impact `serious` or `critical` in the given colour scheme. */
async function seriousViolations(page: Page, colorScheme: 'light' | 'dark'): Promise<string[]> {
  await page.emulateMedia({ colorScheme })
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${colorScheme} ${v.id}: ${v.help}`)
}

for (const { lang, id, path } of pageList()) {
  test(`${lang} ${id}: loads cleanly, stays on its origin and passes axe`, async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin
    const errors: string[] = []
    const foreign: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.protocol !== 'data:' && url.origin !== origin) foreign.push(request.url())
    })

    const response = await page.goto(`${BASE}${path}`)
    expect(response?.status()).toBe(200)
    await expect(page.locator('#snippet')).not.toBeEmpty()

    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('h1')).toHaveCount(1)
    expect(errors).toEqual([])
    expect(foreign).toEqual([])

    expect(await seriousViolations(page, 'light')).toEqual([])
    expect(await seriousViolations(page, 'dark')).toEqual([])

    const links = page.locator('#pages a, #languages a')
    const hrefs = await links.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))
    expect(hrefs.length).toBe(6)
    const statuses = await Promise.all(
      hrefs.map(async (href) => `${href} ${(await page.request.get(href)).status()}`),
    )
    expect(statuses).toEqual(hrefs.map((href) => `${href} 200`))
    await expect(page.locator('#pages [aria-current="page"]')).toHaveCount(1)
  })
}

test('the copy button copies the install command', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(BASE)
  await page.locator('#copy-install').click()
  await expect(page.locator('#copy-status')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm i frontstash')
})
