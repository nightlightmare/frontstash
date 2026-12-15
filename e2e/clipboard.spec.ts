import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window {
    frontstash: typeof import('../src/index')
    copied: Promise<boolean> | undefined
    copyEvents: string[]
  }
}

// copyToClipboard in real browsers (docs/spec.md §6.3, ADR 23): the async Clipboard API in
// Chromium with permissions, and the execCommand fallback in every engine.

const text = 'Привет, clipboard!\n\ttabs & "quotes"'

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html')
  await page.locator('body[data-ready="true"]').waitFor({ state: 'attached' })
})

/** Adds a button that copies `data` on click, so the call runs inside a real user gesture. */
async function clickToCopy(page: Page, data: string): Promise<boolean> {
  await page.evaluate((data) => {
    const button = document.createElement('button')
    button.id = 'copy'
    button.textContent = 'Copy'
    button.addEventListener('click', () => {
      window.copied = window.frontstash.copyToClipboard(data)
    })
    document.body.append(button)
  }, data)
  await page.click('#copy')
  return page.evaluate(() => window.copied!)
}

/** Copies on a key press, which keeps the focus and selection where the test put them. */
async function keyToCopy(page: Page, data: string): Promise<boolean> {
  await page.evaluate((data) => {
    document.addEventListener('keydown', (event) => {
      event.preventDefault()
      window.copied = window.frontstash.copyToClipboard(data)
    })
  }, data)
  await page.keyboard.press('a')
  return page.evaluate(() => window.copied!)
}

test('Chromium: writeText puts the text on the clipboard', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only in Playwright')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  expect(await clickToCopy(page, text)).toBe(true)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
})

test('Chromium: a Blob is written as a ClipboardItem', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only in Playwright')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const result = await page.evaluate(async () => {
    const ok = await window.frontstash.copyToClipboard(new Blob(['blob text']))
    const [item] = await navigator.clipboard.read()
    return { ok, types: item!.types, text: await (await item!.getType('text/plain')).text() }
  })
  expect(result).toEqual({ ok: true, types: ['text/plain'], text: 'blob text' })
})

test.describe('without navigator.clipboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => {
      Object.defineProperty(Navigator.prototype, 'clipboard', { value: undefined })
      window.copyEvents = []
      document.addEventListener('copy', (event) => {
        const ta = event.target as HTMLTextAreaElement
        window.copyEvents.push(ta.value.slice(ta.selectionStart, ta.selectionEnd))
      })
    })
  })

  test('copies with execCommand and cleans up', async ({ page, context, browserName }) => {
    expect(await clickToCopy(page, text)).toBe(true)
    expect(await page.evaluate(() => window.copyEvents)).toEqual([text])
    const after = await page.evaluate(() => ({
      textareas: document.querySelectorAll('textarea').length,
      clipboard: typeof navigator.clipboard,
    }))
    expect(after).toEqual({ textareas: 0, clipboard: 'undefined' })
    if (browserName === 'chromium') {
      // Read back through a fresh page: the test page has no Clipboard API any more.
      await context.grantPermissions(['clipboard-read'])
      const reader = await context.newPage()
      await reader.goto('/e2e/fixture.html')
      expect(await reader.evaluate(() => navigator.clipboard.readText())).toBe(text)
    }
  })

  test('restores the focused input and its selection', async ({ page }) => {
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<input id="field" value="keep me">')
      const field = document.querySelector<HTMLInputElement>('#field')!
      field.focus()
      field.setSelectionRange(1, 4)
    })
    expect(await keyToCopy(page, text)).toBe(true)
    expect(await page.evaluate(() => window.copyEvents)).toEqual([text])
    const field = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement
      return { id: el.id, value: el.value, start: el.selectionStart, end: el.selectionEnd }
    })
    expect(field).toEqual({ id: 'field', value: 'keep me', start: 1, end: 4 })
  })

  test('restores the selection of the page', async ({ page }) => {
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<p id="para">select this paragraph</p>')
      const text = document.querySelector('#para')!.firstChild!
      const range = document.createRange()
      range.setStart(text, 7)
      range.setEnd(text, 11)
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
    })
    expect(await keyToCopy(page, 'x')).toBe(true)
    expect(await page.evaluate(() => window.copyEvents)).toEqual(['x'])
    expect(await page.evaluate(() => getSelection()!.toString())).toBe('this')
  })
})
