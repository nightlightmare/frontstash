// The CSV page's demo (docs/design/promo.md Q9–Q12, Q41): both downloads, per locale, and the
// Excel preview.
import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const HYPERLINK = '=HYPERLINK("https://example.com","Click me")'

/** Clicks `button` and returns the downloaded file's name and bytes. */
async function download(page: Page, button: string): Promise<{ name: string; bytes: Buffer }> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)])
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

test('the naive file has no BOM, uses commas and does not guard the formula', async ({ page }) => {
  await page.goto('/frontstash/')
  const { name, bytes } = await download(page, '#download-naive')
  expect(name).toBe('orders-naive.csv')
  expect([...bytes.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf])
  const text = bytes.toString('utf8')
  expect(text.split('\n')[0]).toBe('ID,Customer,Total,Date,Note')
  expect(text).toContain(`,${HYPERLINK}\n`)
})

for (const [locale, delimiter] of [
  ['ru-RU', ';'],
  ['de-DE', ';'],
  ['en-US', ','],
] as const) {
  test(`the frontstash file for ${locale}: BOM, "${delimiter}", guarded formula`, async ({
    page,
  }) => {
    await page.goto('/frontstash/')
    await page.selectOption('#locale', locale)
    const { name, bytes } = await download(page, '#download-frontstash')
    expect(name).toBe('orders-frontstash.csv')
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const text = bytes.subarray(3).toString('utf8')
    expect(text.split('\r\n')[0]).toBe(['ID', 'Customer', 'Total', 'Date', 'Note'].join(delimiter))
    expect(text).toContain(`${delimiter}"'${HYPERLINK.replaceAll('"', '""')}"\r\n`)
    expect(text).toContain(locale === 'en-US' ? ',1234.5,' : ';1234,5;')
  })
}

test('the preview follows the locale and states the differences in text', async ({ page }) => {
  await page.goto('/frontstash/ru/')
  await expect(page.locator('#locale')).toHaveValue('ru-RU')
  const [naive, frontstash] = [page.locator('.preview').nth(0), page.locator('.preview').nth(1)]
  await expect(naive).toContainText('windows-1251')
  await expect(naive).toContainText('Имена: искажены')
  await expect(frontstash).toContainText('utf-8')
  await expect(frontstash).toContainText('Имена: показаны как написаны.')
  await expect(frontstash.locator('td', { hasText: 'Иван Петров' })).toHaveCount(1)

  await page.selectOption('#locale', 'en-US')
  await expect(naive).toContainText('windows-1252')
  await expect(naive.locator('td', { hasText: 'выполнится как формула' })).toHaveText(
    '=HYPERLINK("https://example.com" (выполнится как формула)',
  )
  await expect(frontstash.locator('.flag')).toHaveCount(0)
  await expect(page.locator('#frontstash-code')).toContainText("locale: 'en-US'")
})

test('the CSV demo passes axe with the preview shown', async ({ page }) => {
  await page.goto('/frontstash/')
  await page.selectOption('#locale', 'de-DE')
  await expect(page.locator('.preview')).toHaveCount(2)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})
