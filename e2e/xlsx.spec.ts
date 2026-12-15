/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import * as XLSX from 'xlsx'
// Expected parts come from the source; the page itself loads the built `dist/xlsx.js`.
import { toXLSX } from '../src/xlsx'
import { unzip } from '../test/unzip'

declare global {
  interface Window {
    frontstashXlsx: typeof import('../src/xlsx')
  }
}

// Plain data only: rows cross into the page through `page.evaluate` (dates as epoch ms).
const rows = [
  { name: 'Иван', total: 1.5, formula: '=SUM(A1:A2)', at: Date.UTC(2024, 0, 2, 23, 30, 5) },
  { name: 'строка 1\nстрока 2', total: -2.25, formula: '007', at: Date.UTC(1999, 11, 31) },
]
const columns = [
  { key: 'name' as const, header: 'Имя' },
  { key: 'total' as const, header: 'Сумма' },
  { key: 'formula' as const, header: 'Формула' },
  { key: 'at' as const, header: 'Дата', type: 'datetime' as const },
]

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
})

async function save(page: Page, compress: boolean): Promise<Buffer> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(
      (args) =>
        window.frontstashXlsx.downloadXLSX(args.rows, 'report.xlsx', {
          columns: args.columns,
          timeZone: 'UTC',
          sheetName: 'Отчёт',
          compress: args.compress,
        }),
      { rows, columns, compress },
    ),
  ])
  expect(download.suggestedFilename()).toBe('report.xlsx')
  return readFile(await download.path())
}

for (const compress of [true, false])
  test(`downloadXLSX saves the toXLSX parts (compress: ${compress})`, async ({ page }) => {
    const body = await save(page, compress)
    const got = await unzip(new Blob([new Uint8Array(body)]))
    const want = await unzip(
      await toXLSX(rows, { columns, timeZone: 'UTC', sheetName: 'Отчёт', compress: false }),
    )
    expect(got.map((e) => [e.name, e.data.toString('utf8')])).toEqual(
      want.map((e) => [e.name, e.data.toString('utf8')]),
    )
    // The worksheet is large enough to shrink wherever the browser has `deflate-raw`.
    if (compress) expect(got.find((e) => e.name.endsWith('sheet1.xml'))!.method).toBe(8)

    const wb = XLSX.read(body, { cellNF: true })
    expect(wb.SheetNames).toEqual(['Отчёт'])
    const sheet = wb.Sheets['Отчёт']!
    expect(sheet['C2']).toMatchObject({ t: 's', v: '=SUM(A1:A2)' })
    expect(sheet['C2'].f).toBeUndefined()
    expect(sheet['C3']).toMatchObject({ t: 's', v: '007' })
    expect(sheet['B3']).toMatchObject({ t: 'n', v: -2.25 })
    expect(sheet['D2'].v).toBe(Date.UTC(2024, 0, 2, 23, 30, 5) / 864e5 + 25569)
    expect(XLSX.SSF.is_date(sheet['D2'].z)).toBe(true)
  })
