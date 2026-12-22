// The Import page (docs/design/promo.md Q15): a file input and a drop zone into parseCSV, the
// detected encoding and delimiter, the first rows; two generated samples to download or try.
import { parseCSV, type ParseDelimiter } from 'frontstash/csv'
import { downloadFile } from 'frontstash/download'
import { showSnippet } from './layout'
import { MAX_BYTES, megabytes, PREVIEW_ROWS } from './limits'
import { excelSample, oneCSample, type Sample } from './samples'
import snippet from './snippets/import.ts?raw'
import { fill, readStrings } from './strings'
import { cellTable, element } from './table'

showSnippet(snippet)

interface Strings {
  file: string
  encoding: string
  delimiter: string
  rows: string
  caption: string
  more: string
  empty: string
  tooLarge: string
  failed: string
  delimiters: Record<ParseDelimiter, string>
}

const t = readStrings<Strings>('import-strings')
const result = document.querySelector<HTMLElement>('#result')
const show = (...nodes: Node[]): void => result?.replaceChildren(...nodes)

/** Parses `bytes` and shows the detected settings and the first rows. */
function showParsed(name: string, bytes: ArrayBuffer | Uint8Array): void {
  const { rows, headers = [], encoding, delimiter } = parseCSV(bytes)
  const facts = element('ul')
  for (const text of [
    fill(t.file, { name }),
    fill(t.encoding, { encoding: encoding ?? '' }),
    fill(t.delimiter, { delimiter: t.delimiters[delimiter] }),
    fill(t.rows, { count: rows.length }),
  ])
    facts.append(element('li', {}, text))
  if (!rows.length) return show(facts, element('p', {}, t.empty))
  const shown = rows.slice(0, PREVIEW_ROWS)
  const nodes: Node[] = [
    facts,
    element(
      'div',
      { class: 'table-wrap' },
      cellTable(
        fill(t.caption, { name, shown: shown.length }),
        headers,
        shown.map((row) => headers.map((h) => ({ text: row[h] ?? '' }))),
      ),
    ),
  ]
  if (rows.length > shown.length)
    nodes.push(element('p', {}, fill(t.more, { count: rows.length - shown.length })))
  show(...nodes)
}

/** The one handler of the input and the drop zone. */
async function open(file: File): Promise<void> {
  if (file.size > MAX_BYTES) {
    show(
      element(
        'p',
        { class: 'error' },
        fill(t.tooLarge, { name: file.name, size: megabytes(file.size) }),
      ),
    )
    return
  }
  try {
    showParsed(file.name, await file.arrayBuffer())
  } catch (error) {
    show(
      element('p', { class: 'error' }, fill(t.failed, { name: file.name, message: String(error) })),
    )
  }
}

const input = document.querySelector<HTMLInputElement>('#csv-file')
input?.addEventListener('change', () => {
  const file = input.files?.[0]
  if (file) void open(file)
})

const zone = document.querySelector<HTMLElement>('#dropzone')
zone?.addEventListener('dragover', (event) => {
  event.preventDefault()
  zone.classList.add('over')
})
zone?.addEventListener('dragleave', () => zone.classList.remove('over'))
zone?.addEventListener('drop', (event) => {
  event.preventDefault()
  zone.classList.remove('over')
  const file = event.dataTransfer?.files[0]
  if (file) void open(file)
})

const samples: Record<string, () => Sample> = { '1c': oneCSample, excel: excelSample }
for (const [id, make] of Object.entries(samples)) {
  document.querySelector(`#sample-${id}`)?.addEventListener('click', () => {
    const { name, bytes, mime } = make()
    downloadFile(bytes, name, { mime })
  })
  document.querySelector(`#try-${id}`)?.addEventListener('click', () => {
    const { name, bytes } = make()
    showParsed(name, bytes)
  })
}
