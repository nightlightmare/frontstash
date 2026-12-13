/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Page } from '@playwright/test'
// Expected bytes come from the source; the page itself loads the built `dist/index.js`.
import { toCSV } from '../src/index'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
  }
}

const rows = [
  { id: 1, name: 'Иван Петров', note: 'comma, "quotes"\nand a line break', total: 1234.5 },
  { id: 2, name: '=HYPERLINK("http://evil")', note: '', total: -7 },
]

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
})

async function capture(page: Page, trigger: () => Promise<unknown>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()])
  return download
}

async function bytes(download: Download): Promise<Buffer> {
  return readFile(await download.path())
}

test('downloadCSV saves the exact toCSV bytes, BOM included', async ({ page }) => {
  const download = await capture(page, () =>
    page.evaluate((r) => window.frontstash.downloadCSV(r, 'orders.csv', { locale: 'ru-RU' }), rows),
  )
  expect(download.suggestedFilename()).toBe('orders.csv')
  const body = await bytes(download)
  expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  expect(body.equals(Buffer.from(toCSV(rows, { locale: 'ru-RU' }), 'utf8'))).toBe(true)
  expect(body.toString('utf8')).toContain(`"'=HYPERLINK(""http://evil"")"`)
})

test('downloadFile saves binary data byte for byte', async ({ page }) => {
  const download = await capture(page, () =>
    page.evaluate(() =>
      window.frontstash.downloadFile(new Uint8Array([0, 1, 2, 253, 254, 255]), 'data.bin'),
    ),
  )
  expect(download.suggestedFilename()).toBe('data.bin')
  expect([...(await bytes(download))]).toEqual([0, 1, 2, 253, 254, 255])
})

test('downloadJSON saves pretty JSON', async ({ page }) => {
  const download = await capture(page, () =>
    page.evaluate(() => window.frontstash.downloadJSON({ a: [1, 'б'] }, 'state.json')),
  )
  expect(download.suggestedFilename()).toBe('state.json')
  expect((await bytes(download)).toString('utf8')).toBe('{\n  "a": [\n    1,\n    "б"\n  ]\n}')
})

test('file names are sanitized before they reach the browser', async ({ page }) => {
  const download = await capture(page, () =>
    page.evaluate(() => window.frontstash.downloadFile('x', 'a/b:c?.txt')),
  )
  expect(download.suggestedFilename()).toBe('a_b_c_.txt')
})

test('downloadURL saves same-origin and data: URLs', async ({ page }) => {
  const sameOrigin = await capture(page, () =>
    page.evaluate(() => window.frontstash.downloadURL('/e2e/same-origin.txt', 'copy.txt')),
  )
  expect(sameOrigin.suggestedFilename()).toBe('copy.txt')
  expect((await bytes(sameOrigin)).toString('utf8')).toBe('same-origin file\n')

  const data = await capture(page, () =>
    page.evaluate(() => window.frontstash.downloadURL('data:text/plain,hello', 'hello.txt')),
  )
  expect(data.suggestedFilename()).toBe('hello.txt')
  expect((await bytes(data)).toString('utf8')).toBe('hello')
})

test('the temporary link is removed and the object URL is revoked later', async ({ page }) => {
  const revoked = await page.evaluate(async () => {
    const calls: string[] = []
    const original = URL.revokeObjectURL
    URL.revokeObjectURL = (url) => {
      calls.push(url)
      original(url)
    }
    window.frontstash.downloadFile('x', 'x.txt')
    const right = { links: document.querySelectorAll('a').length, revoked: calls.length }
    await new Promise((resolve) => setTimeout(resolve, 1100))
    return { ...right, later: calls.length }
  })
  expect(revoked).toEqual({ links: 0, revoked: 0, later: 1 })
})
