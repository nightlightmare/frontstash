/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
// Expected bytes come from the source; the page itself loads the built `dist/index.js`.
import { toZip, type ZipEntry } from '../src/index'
import { unzip } from '../test/unzip'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
  }
}

// Plain data only: entries cross into the page through `page.evaluate`.
const files = [
  { name: 'report.csv', text: 'id,name\r\n1,Иван\r\n'.repeat(50) },
  { name: 'папка/файл 📊.txt', text: 'unicode name' },
  { name: '../escape.txt', text: 'kept inside' },
  { name: 'report.csv', text: 'duplicate' },
]
const lastModified = new Date(2024, 4, 6, 7, 8, 10).getTime()
const names = ['report.csv', 'папка/файл 📊.txt', 'escape.txt', 'report (2).csv']

let hasUnzip = true
try {
  execFileSync('unzip', ['-v'], { stdio: 'ignore' })
} catch {
  hasUnzip = false
}

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
})

async function save(page: Page, compress: boolean): Promise<Buffer> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(
      (args) =>
        window.frontstash.downloadZip(
          args.files.map((f) => ({ name: f.name, data: f.text, lastModified: args.lastModified })),
          'archive.zip',
          { compress: args.compress },
        ),
      { files, lastModified, compress },
    ),
  ])
  expect(download.suggestedFilename()).toBe('archive.zip')
  return readFile(await download.path())
}

test('downloadZip saves the exact toZip bytes (stored)', async ({ page }) => {
  const body = await save(page, false)
  const entries: ZipEntry[] = files.map((f) => ({ name: f.name, data: f.text, lastModified }))
  const expected = Buffer.from(await (await toZip(entries, { compress: false })).arrayBuffer())
  expect(body.equals(expected)).toBe(true)
})

test('downloadZip deflates in the browser and the archive reads back', async ({ page }) => {
  const body = await save(page, true)
  const entries = await unzip(new Blob([new Uint8Array(body)]))
  expect(entries.map((e) => e.name)).toEqual(names)
  expect(entries.map((e) => e.data.toString('utf8'))).toEqual(files.map((f) => f.text))
  // The repeated CSV shrinks, so it is deflated wherever the browser has `deflate-raw`.
  expect(entries[0]!.method).toBe(8)
})

test('unzip -t accepts the downloaded archive', async ({ page }, info) => {
  test.skip(!hasUnzip && !process.env.CI, 'unzip is not installed')
  // One download at a time: both trigger the page's download event.
  const archives = [await save(page, true), await save(page, false)]
  for (const [i, body] of archives.entries()) {
    const path = info.outputPath(`archive-${i}.zip`)
    // oxlint-disable-next-line no-await-in-loop
    await writeFile(path, body)
    expect(execFileSync('unzip', ['-t', path], { encoding: 'utf8' })).toContain(
      'No errors detected',
    )
  }
})
