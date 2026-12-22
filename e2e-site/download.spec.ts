// The downloads page's demo (docs/design/promo.md Q17) in Chromium.
import { readFile, stat } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ORDERS } from '../site/src/download/data'
import { BASE } from '../site/pages.mjs'
import { unzip } from '../test/unzip'

const URL_EN = `${BASE}download/`
const URL_RU = `${BASE}ru/download/`

/** axe violations of impact `serious` or `critical` in the demo, in the given colour scheme. */
async function violations(page: Page, colorScheme: 'light' | 'dark'): Promise<string[]> {
  await page.emulateMedia({ colorScheme })
  const { violations: found } = await new AxeBuilder({ page }).include('#demo').analyze()
  return found
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${colorScheme} ${v.id}`)
}

/** Fails the test on console errors and uncaught exceptions. */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

/** Hides `showSaveFilePicker`, so Chromium takes the in-memory path of Firefox and Safari. */
async function withoutPicker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
}

test('the JSON download gets the sanitized name', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(URL_EN)
  const name = page.getByRole('textbox', { name: 'File name' })
  await expect(name).toHaveValue('report: Q1/2025?.json')
  await expect(page.locator('#json-sanitized')).toHaveText('report_ Q1_2025_.json')
  await name.fill('a<b>|c*.json ')
  await expect(page.locator('#json-sanitized')).toHaveText('a_b__c_.json')
  await name.fill('report: Q1/2025?.json')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#json-download').click(),
  ])
  expect(download.suggestedFilename()).toBe('report_ Q1_2025_.json')
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(ORDERS)
  await expect(page.locator('#json-status')).toHaveText(
    'Downloaded the orders as report_ Q1_2025_.json.',
  )
  expect(errors).toEqual([])
})

test('the ZIP has the CSV, the XLSX and a JSON with a Cyrillic name', async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto(URL_EN)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#zip-download').click(),
  ])
  expect(download.suggestedFilename()).toBe('orders.zip')
  const entries = await unzip(new Blob([await readFile(await download.path())]))
  expect(entries.map((e) => e.name)).toEqual(['orders.csv', 'orders.xlsx', 'заказы.json'])
  // UTF-8 names (flag bit 11).
  for (const entry of entries) expect(entry.flags & 0x800).toBe(0x800)
  const [csv, xlsx, json] = entries
  expect(csv!.data.toString('utf8')).toContain('Иван Петров')
  expect(xlsx!.data.subarray(0, 2).toString('latin1')).toBe('PK')
  expect(JSON.parse(json!.data.toString('utf8'))).toEqual(ORDERS)
  await expect(page.locator('#zip-status')).toContainText('Downloaded orders.zip')
  expect(errors).toEqual([])
})

test('the ~50 MB stream downloads through the in-memory fallback', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  await withoutPicker(page)
  await page.goto(URL_EN)
  await expect(page.locator('#stream-picker')).toContainText('has no showSaveFilePicker')
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 100_000 }),
    page.locator('#stream-start').click(),
  ])
  expect(download.suggestedFilename()).toBe('orders-large.csv')
  const file = await download.path()
  expect((await stat(file)).size).toBeGreaterThan(45e6)
  const head = (await readFile(file)).subarray(0, 200).toString('utf8')
  expect(head).toMatch(/^﻿id,date,sku,quantity,price,total,comment\r?\n1,2025-01-01,SKU-00000,/)
  await expect(page.locator('#stream-status')).toContainText("saveStream → 'downloaded'")
  await expect(page.locator('#stream-start')).toBeEnabled()
  await expect(page.locator('#stream-abort')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Stop aborts the stream and nothing is downloaded', async ({ page }) => {
  const errors = watchErrors(page)
  await withoutPicker(page)
  await page.goto(URL_EN)
  const downloads: string[] = []
  page.on('download', (d) => downloads.push(d.suggestedFilename()))
  await page.locator('#stream-start').click()
  await expect(page.locator('#stream-progress')).toContainText('Written:')
  await page.locator('#stream-abort').click()
  await expect(page.locator('#stream-status')).toHaveText(
    'Stopped: the stream was cancelled and nothing was saved.',
  )
  await expect(page.locator('#stream-start')).toBeEnabled()
  // Give a late download every chance to show up.
  await page.waitForTimeout(1500)
  expect(downloads).toEqual([])
  expect(errors).toEqual([])
})

test('the clipboard panel copies the CSV and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(URL_EN)
  await page.locator('#clipboard-copy').click()
  await expect(page.locator('#clipboard-status')).toHaveText(
    'Copied the orders as CSV: paste them into a spreadsheet or a text editor.',
  )
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toBe(await page.locator('#clipboard-text').textContent())
  expect(text.startsWith('ID,Date,Customer,City,Total,Note')).toBe(true)
})

for (const url of [URL_EN, URL_RU]) {
  test(`axe passes on ${url} with every panel used`, async ({ page, context }) => {
    const errors = watchErrors(page)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await withoutPicker(page)
    await page.goto(url)
    await Promise.all([page.waitForEvent('download'), page.locator('#json-download').click()])
    await Promise.all([page.waitForEvent('download'), page.locator('#zip-download').click()])
    await page.locator('#stream-start').click()
    await page.locator('#stream-abort').click()
    await expect(page.locator('#stream-status')).not.toBeEmpty()
    await page.locator('#clipboard-copy').click()
    await expect(page.locator('#clipboard-status')).not.toBeEmpty()
    expect([...(await violations(page, 'light')), ...(await violations(page, 'dark'))]).toEqual([])
    expect(errors).toEqual([])
  })
}
