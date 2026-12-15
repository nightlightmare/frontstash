/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
// Expected bytes come from the source; the page itself loads the built `dist/index.js`.
import { toCSV } from '../src/index'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
    /** Bytes written through the mocked picker (Chromium only). */
    saved?: { name: string; types: unknown; bytes: number[]; aborted: boolean }
  }
}

const rows = Array.from({ length: 500 }, (_, i) => ({
  id: i,
  name: i % 2 ? 'Иван Петров 📊' : '=HYPERLINK("http://evil")',
  note: 'comma, "quotes"\nand a line break',
  total: i * 1.5,
}))

async function open(page: import('@playwright/test').Page) {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
}

test.describe('fallback download', () => {
  test.beforeEach(async ({ page, browserName }) => {
    // Chromium has the picker; the native dialog cannot be driven, so remove it there to
    // exercise the same fallback Firefox and WebKit take natively.
    if (browserName === 'chromium')
      await page.addInitScript(
        () => delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker,
      )
    await open(page)
  })

  test('the picker is missing outside Chromium', async ({ page, browserName }) => {
    test.skip(browserName === 'chromium', 'Chromium ships the picker')
    expect(await page.evaluate(() => 'showSaveFilePicker' in window)).toBe(false)
  })

  test('saveStream(toCSVStream(rows)) downloads exactly toCSV(rows)', async ({ page }) => {
    const [download, result] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(
        (r) =>
          window.frontstash.saveStream(window.frontstash.toCSVStream(r), 'orders:2024.csv', {
            mime: 'text/csv;charset=utf-8',
          }),
        rows,
      ),
    ])
    expect(result).toBe('downloaded')
    expect(download.suggestedFilename()).toBe('orders_2024.csv')
    const body = await readFile(await download.path())
    expect(body.equals(Buffer.from(toCSV(rows), 'utf8'))).toBe(true)
  })

  test('fallback: "none" resolves "unsupported" without a download', async ({ page }) => {
    let downloads = 0
    page.on('download', () => downloads++)
    const result = await page.evaluate(() =>
      window.frontstash.saveStream(window.frontstash.toCSVStream([{ a: 1 }]), 'a.csv', {
        fallback: 'none',
      }),
    )
    expect(result).toBe('unsupported')
    expect(downloads).toBe(0)
  })
})

test.describe('File System Access API (Chromium, mocked picker)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium only')

  test.beforeEach(async ({ page }) => {
    // Replaces the native picker with a writable that records what would reach the file.
    await page.addInitScript(() => {
      const enc = new TextEncoder()
      Object.assign(window, {
        showSaveFilePicker: async (opts: { suggestedName: string; types: unknown }) => {
          const saved = { name: opts.suggestedName, types: opts.types, bytes: [] as number[] }
          return {
            createWritable: async () =>
              new WritableStream<string | Uint8Array>({
                write(chunk) {
                  saved.bytes.push(...(typeof chunk === 'string' ? enc.encode(chunk) : chunk))
                },
                close() {
                  window.saved = { ...saved, aborted: false }
                },
                abort() {
                  window.saved = { ...saved, aborted: true }
                },
              }),
          }
        },
      })
    })
    await open(page)
  })

  test('saveStream pipes toCSVStream(rows) into the picked file', async ({ page }) => {
    const result = await page.evaluate(
      (r) =>
        window.frontstash.saveStream(window.frontstash.toCSVStream(r), 'orders:2024.csv', {
          mime: 'text/csv;charset=utf-8',
        }),
      rows,
    )
    expect(result).toBe('saved')
    const saved = (await page.evaluate(() => window.saved))!
    expect(saved.name).toBe('orders_2024.csv')
    expect(saved.types).toEqual([{ accept: { 'text/csv': ['.csv'] } }])
    expect(saved.aborted).toBe(false)
    expect(Buffer.from(saved.bytes).equals(Buffer.from(toCSV(rows), 'utf8'))).toBe(true)
  })

  test('an abort during the write aborts the file and rejects with the reason', async ({
    page,
  }) => {
    const outcome = await page.evaluate(async () => {
      const ctl = new AbortController()
      let n = 0
      const stream = new ReadableStream<string>({
        pull(c) {
          c.enqueue(`chunk ${n++}\n`)
          if (n === 3) ctl.abort(new Error('stop'))
        },
      })
      try {
        return await window.frontstash.saveStream(stream, 'a.txt', { signal: ctl.signal })
      } catch (e) {
        return (e as Error).message
      }
    })
    expect(outcome).toBe('stop')
    expect((await page.evaluate(() => window.saved))!.aborted).toBe(true)
  })
})
