// The downloads page's interactive demo (docs/spec.md §4.3, docs/design/promo.md Q17): a JSON
// download with a live `sanitizeFilename` preview, a ZIP of the orders as CSV, XLSX and JSON, a
// ~50 MB `saveStream` export with a Stop button, `copyToClipboard`, and why the usual
// `createObjectURL` snippet goes wrong.
import { toCSV, toCSVStream } from 'frontstash/csv'
import {
  copyToClipboard,
  downloadJSON,
  downloadZip,
  sanitizeFilename,
  saveStream,
} from 'frontstash/download'
import { toXLSX } from 'frontstash/xlsx'
import { button, h, mount, p, pageLang, panel, rich, setRich } from '../panel'
import { byteCounter, largeRows, ORDERS, type Order } from './data'
import { STRINGS } from './strings'

const lang = pageLang()
const t = STRINGS[lang]

/** Megabytes with one decimal, in the page language. */
const mb = (bytes: number): string =>
  new Intl.NumberFormat(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(
    bytes / 1e6,
  )

const message = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

/** The orders table's columns, with typed dates and totals for the XLSX file. */
const COLUMNS: { key: keyof Order; header: string; type?: 'number' | 'date' }[] = [
  { key: 'id', header: 'ID' },
  { key: 'date', header: 'Date', type: 'date' },
  { key: 'customer', header: 'Customer' },
  { key: 'city', header: 'City' },
  { key: 'total', header: 'Total', type: 'number' },
  { key: 'note', header: 'Note' },
]

// 1. JSON with a safe file name -----------------------------------------------------------------

function jsonPanel(): HTMLElement {
  const input = h('input', {
    id: 'json-name',
    type: 'text',
    autocomplete: 'off',
    spellcheck: 'false',
  })
  input.value = 'report: Q1/2025?.json'
  const result = h('output', { id: 'json-sanitized', for: 'json-name' })
  const show = (): void => {
    result.replaceChildren(h('code', {}, sanitizeFilename(input.value)))
  }
  input.addEventListener('input', show)
  show()
  const status = h('p', { id: 'json-status', role: 'status' })
  return panel(
    'json',
    t.json.title,
    p(t.json.intro),
    h('label', { for: 'json-name' }, t.json.label),
    input,
    h('p', {}, `${t.json.result}: `, result),
    button('json-download', t.json.download, () => {
      downloadJSON(ORDERS, input.value)
      setRich(status, t.json.done(sanitizeFilename(input.value)))
    }),
    status,
  )
}

// 2. ZIP ----------------------------------------------------------------------------------------

/** The archive's entries: the orders as CSV, XLSX and JSON (the last one with a Cyrillic name). */
export const ZIP_NAMES = ['orders.csv', 'orders.xlsx', 'заказы.json'] as const

function zipPanel(): HTMLElement {
  const status = h('p', { id: 'zip-status', role: 'status' })
  const run = button('zip-download', t.zip.download, async () => {
    run.disabled = true
    setRich(status, t.zip.working)
    try {
      const [csv, xlsx, json] = ZIP_NAMES
      await downloadZip(
        [
          { name: csv, data: toCSV(ORDERS, { columns: COLUMNS }) },
          { name: xlsx, data: await toXLSX(ORDERS, { columns: COLUMNS, sheetName: 'Orders' }) },
          { name: json, data: JSON.stringify(ORDERS, null, 2) },
        ],
        'orders.zip',
      )
      setRich(status, t.zip.done('orders.zip', ZIP_NAMES.map((n) => `\`${n}\``).join(', ')))
    } catch (error) {
      setRich(status, t.zip.failed(message(error)))
    } finally {
      run.disabled = false
    }
  })
  return panel('zip', t.zip.title, p(t.zip.intro), run, status)
}

// 3. saveStream ---------------------------------------------------------------------------------

function streamPanel(): HTMLElement {
  const progress = h('p', { id: 'stream-progress' })
  const status = h('p', { id: 'stream-status', role: 'status' })
  let controller: AbortController | undefined
  const abort = button('stream-abort', t.stream.abort, () => controller?.abort())
  abort.disabled = true
  const start = button('stream-start', t.stream.start, async () => {
    controller = new AbortController()
    const { signal } = controller
    start.disabled = true
    abort.disabled = false
    status.textContent = ''
    // The progress line is not a live region and changes at most four times a second.
    let bytes = 0
    let shownAt = 0
    const counter = byteCounter((n) => {
      bytes = n
      const now = Date.now()
      if (now - shownAt < 250) return
      shownAt = now
      progress.textContent = t.stream.progress(mb(n))
    })
    try {
      // Called synchronously in the click handler: the save picker needs the click's activation.
      const result = await saveStream(
        toCSVStream(largeRows()).pipeThrough(counter),
        'orders-large.csv',
        { mime: 'text/csv', signal },
      )
      progress.textContent = ''
      setRich(status, t.stream.result(result, mb(bytes)))
    } catch (error) {
      progress.textContent = ''
      setRich(status, signal.aborted ? t.stream.aborted : t.stream.failed(message(error)))
    } finally {
      controller = undefined
      start.disabled = false
      abort.disabled = true
    }
  })
  return panel(
    'stream',
    t.stream.title,
    p(t.stream.intro),
    p(t.stream.picker('showSaveFilePicker' in globalThis), { id: 'stream-picker' }),
    p(t.stream.browsers, { class: 'note' }),
    h('div', { class: 'actions' }, start, abort),
    progress,
    status,
  )
}

// 4. Clipboard ----------------------------------------------------------------------------------

function clipboardPanel(): HTMLElement {
  const csv = toCSV(ORDERS, { columns: COLUMNS, bom: false })
  const status = h('p', { id: 'clipboard-status', role: 'status' })
  return panel(
    'clipboard',
    t.clipboard.title,
    p(t.clipboard.intro),
    h('pre', { id: 'clipboard-text', tabindex: '0' }, h('code', { lang: 'en' }, csv)),
    button('clipboard-copy', t.clipboard.copy, async () => {
      setRich(status, (await copyToClipboard(csv)) ? t.clipboard.copied : t.clipboard.failed)
    }),
    status,
  )
}

// Revoke timing ---------------------------------------------------------------------------------

const NAIVE = `const a = document.createElement('a')
a.href = URL.createObjectURL(blob); a.download = name
a.click(); URL.revokeObjectURL(a.href)`

function revokePanel(): HTMLElement {
  return panel(
    'revoke',
    t.revoke.title,
    p(t.revoke.intro),
    h('pre', { class: 'snippet' }, h('code', { lang: 'en' }, NAIVE)),
    h('ul', {}, ...t.revoke.problems.map((text) => h('li', {}, rich(text)))),
    p(t.revoke.fix),
  )
}

/** Fills the page's `#demo` section. */
export function mountDownloadDemo(): void {
  mount(jsonPanel(), zipPanel(), streamPanel(), clipboardPanel(), revokePanel())
}
