// The CSV page (docs/design/promo.md Q9–Q12): the orders table, the naive and the frontstash
// download, and "What Excel will roughly show" for both files in the chosen locale.
import { toCSV } from 'frontstash/csv'
import { downloadCSV, downloadFile } from 'frontstash/download'
import { csvColumns } from './columns'
import { orders, orderTable } from './data'
import { showSnippet } from './layout'
import { naiveCSV } from './naive'
import naiveSource from './naive.ts?raw'
import { defaultLocale, excelPreview, summarize, type Preview } from './preview'
import snippet from './snippets/csv.ts?raw'
import { fill, readStrings } from './strings'
import { cellTable, element } from './table'

showSnippet(snippet)

interface Strings {
  naiveTitle: string
  frontstashTitle: string
  reading: string
  comma: string
  semicolon: string
  gridCaption: string
  shapeOk: string
  shapeBad: string
  textOk: string
  textBad: string
  formulasNone: string
  formulas: string
  formula: string
  row: string
}

const t = readStrings<Strings>('csv-strings')
const table = orderTable()
const select = document.querySelector<HTMLSelectElement>('#locale')
const locale = (): string => select?.value ?? defaultLocale(document.documentElement.lang)

/** The options of the frontstash export: typed columns, the locale's delimiter, UTC dates. */
const csvOptions = () =>
  ({ columns: csvColumns, delimiter: 'auto', locale: locale(), timeZone: 'UTC' }) as const

const naiveText = (): string => naiveCSV(table)

// The exporter's source without its comment, as the code being compared.
document.querySelector('#naive-code')!.textContent = naiveSource
  .split('\n')
  .filter((line) => line && !line.startsWith('//'))
  .join('\n')
const showCall = (): void => {
  document.querySelector('#frontstash-code')!.textContent =
    `downloadCSV(orders, 'orders-frontstash.csv', {\n` +
    `  columns, // total: 'number', date: 'date'\n` +
    `  delimiter: 'auto',\n` +
    `  locale: '${locale()}',\n` +
    `})`
}

const ordersBox = document.querySelector<HTMLElement>('#orders')
ordersBox?.append(
  cellTable(
    ordersBox.dataset.caption ?? '',
    table[0]!,
    table.slice(1).map((row) => row.map((text) => ({ text }))),
  ),
)

/** One file's grid with the differences in words above it. */
function grid(title: string, preview: Preview): HTMLElement {
  const s = summarize(preview, table)
  const wrap = element('div', { class: 'preview' })
  wrap.append(element('h4', {}, title))
  const facts = element('ul')
  const delimiter = preview.delimiter === ';' ? t.semicolon : t.comma
  const values = {
    encoding: preview.encoding,
    delimiter,
    rows: s.rows,
    columns: s.columns,
    wantRows: table.length,
    wantColumns: table[0]!.length,
    count: s.formulas,
  }
  for (const text of [
    t.reading,
    s.shapeOk ? t.shapeOk : t.shapeBad,
    s.textOk ? t.textOk : t.textBad,
    s.formulas ? t.formulas : t.formulasNone,
  ])
    facts.append(element('li', {}, fill(text, values)))
  wrap.append(facts)
  const letters = Array.from({ length: s.columns }, (_, i) => String.fromCharCode(65 + i))
  wrap.append(
    element(
      'div',
      { class: 'table-wrap' },
      cellTable(
        fill(t.gridCaption, { title, locale: locale() }),
        letters,
        preview.rows.map((row) =>
          row.map((cell) => ({ text: cell.text, note: cell.formula ? t.formula : undefined })),
        ),
        t.row,
      ),
    ),
  )
  return wrap
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)

function showPreview(): void {
  showCall()
  document
    .querySelector('#preview')
    ?.replaceChildren(
      grid(t.naiveTitle, excelPreview(utf8(naiveText()), locale())),
      grid(t.frontstashTitle, excelPreview(utf8(toCSV(orders, csvOptions())), locale())),
    )
}

select?.addEventListener('change', showPreview)
document.querySelector('#download-naive')?.addEventListener('click', () => {
  downloadFile(naiveText(), 'orders-naive.csv', { mime: 'text/csv;charset=utf-8' })
})
document.querySelector('#download-frontstash')?.addEventListener('click', () => {
  downloadCSV(orders, 'orders-frontstash.csv', csvOptions())
})
showPreview()
