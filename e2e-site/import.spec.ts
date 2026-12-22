// The Import page's demo (docs/design/promo.md Q15, Q20): generated samples through the file
// input, the size limit, no network, axe.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Requests over the network made after the page has loaded. */
function watchRequests(page: Page): string[] {
  const requests: string[] = []
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url())
  })
  return requests
}

/** Clicks a sample button and returns the downloaded file's path and name. */
async function downloadSample(page: Page, button: string): Promise<{ path: string; name: string }> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)])
  return { path: (await file.path())!, name: file.suggestedFilename() }
}

for (const [id, encoding, delimiter, first] of [
  [
    '1c',
    'windows-1251',
    '; (semicolon)',
    ['1', 'Ёлочная гирлянда "Звезда"', '2', '450,00', '900,00', '14.03.2025'],
  ],
  ['excel', 'utf-8', ', (comma)', ['1001', 'Иван Петров', 'Москва', '1234.50', '2025-03-14']],
] as const) {
  test(`the ${id} sample opens through the file input as ${encoding}`, async ({ page }) => {
    await page.goto('/frontstash/import/')
    await page.waitForLoadState('load')
    const requests = watchRequests(page)
    const sample = await downloadSample(page, `#sample-${id}`)
    expect(sample.name).toMatch(/^sample-.*\.csv$/)
    await page.setInputFiles('#csv-file', sample.path)

    const result = page.locator('#result')
    await expect(result).toContainText(`Encoding: ${encoding}`)
    await expect(result).toContainText(`Delimiter: ${delimiter}`)
    await expect(result).toContainText('Rows: 3 (without the header)')
    await expect(result.locator('tbody tr').first().locator('td')).toHaveText([...first])
    expect(requests).toEqual([])
  })
}

test('"Try it here" feeds a sample straight into the parser', async ({ page }) => {
  await page.goto('/frontstash/ru/import/')
  await page.click('#try-1c')
  const result = page.locator('#result')
  await expect(result).toContainText('Кодировка: windows-1251')
  await expect(result).toContainText('Разделитель: ; (точка с запятой)')
  await expect(result.locator('th[scope="col"]').first()).toHaveText('№')
})

test('an oversized file is refused with a message', async ({ page }) => {
  await page.goto('/frontstash/import/')
  await page.setInputFiles('#csv-file', {
    name: 'huge.csv',
    mimeType: 'text/csv',
    buffer: Buffer.alloc(20 * 1024 * 1024 + 1, 0x61),
  })
  await expect(page.locator('#result .error')).toContainText(
    'huge.csv is 20.0 MB. This demo opens files up to 20 MB',
  )
  await expect(page.locator('#result table')).toHaveCount(0)
})

test('the Import demo passes axe with a result shown', async ({ page }) => {
  await page.goto('/frontstash/import/')
  await page.click('#try-excel')
  await expect(page.locator('#result table')).toHaveCount(1)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})
