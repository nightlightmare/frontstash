// The XLSX page's demo (docs/design/promo.md Q13): the download is a real workbook with the
// formula-looking note as an inline string and typed date cells.
import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { unzip } from '../test/unzip'

const HYPERLINK = '=HYPERLINK(&#34;https://example.com&#34;,&#34;Click me&#34;)'

test('downloads a workbook with text cells, typed dates and the sanitized sheet name', async ({
  page,
}) => {
  await page.goto('/frontstash/xlsx/')
  await page.fill('#sheet-name', 'Q1: orders [draft]')
  await expect(page.locator('#sheet-used')).toHaveText('Q1_ orders _draft_')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download-xlsx')])
  expect(file.suggestedFilename()).toBe('orders.xlsx')
  const bytes = await readFile((await file.path())!)
  expect([...bytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])

  const entries = await unzip(new Blob([new Uint8Array(bytes)]))
  const part = (name: string): string => entries.find((e) => e.name === name)!.data.toString()
  const sheet = part('xl/worksheets/sheet1.xml')
  expect(sheet).not.toContain('<f>')
  expect(sheet).toContain(`<c r="F3" t="inlineStr"><is><t>${HYPERLINK}</t></is></c>`)
  // 2025-03-14 and 2025-03-14 09:30 UTC as serial numbers, styled with the date formats.
  expect(sheet).toContain('<c r="D2" s="1"><v>45730</v></c>')
  expect(sheet).toContain('<c r="E2" s="2"><v>45730.39583333333</v></c>')
  expect(sheet).toContain('<c r="C3"><v>-20</v></c>')
  expect(part('xl/styles.xml')).toContain('<xf numFmtId="14" applyNumberFormat="1"/>')
  expect(part('xl/workbook.xml')).toContain('<sheet name="Q1_ orders _draft_"')
})

test('shows the bundle budget and the size of the generated file', async ({ page }) => {
  await page.goto('/frontstash/ru/xlsx/')
  await expect(page.locator('#bundle-size strong')).toHaveText(/^\d+(\.\d+)? kB$/)
  await expect(page.locator('#file-size')).toHaveText(/^Сгенерированный orders\.xlsx: \d+ байт\.$/)
})

test('the XLSX demo passes axe', async ({ page }) => {
  await page.goto('/frontstash/xlsx/')
  await expect(page.locator('#file-size')).not.toBeEmpty()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
})
