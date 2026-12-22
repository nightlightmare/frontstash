// The XLSX page (docs/design/promo.md Q13): the orders table through `downloadXLSX` with typed
// columns, the sanitized sheet name and the size of the generated file.
import { downloadXLSX, toXLSX, type XlsxOptions } from 'frontstash/xlsx'
import { xlsxColumns } from './columns'
import { orders, orderTable, type Order } from './data'
import { showSnippet } from './layout'
import { sheetName } from './sheet'
import snippet from './snippets/xlsx.ts?raw'
import { fill, readStrings } from './strings'
import { cellTable } from './table'

showSnippet(snippet)

const t = readStrings<{ fileSize: string }>('xlsx-strings')
const input = document.querySelector<HTMLInputElement>('#sheet-name')

/** The export options: typed columns, the typed sheet name and UTC dates, as in the table. */
const options = (): XlsxOptions<Order> => ({
  columns: xlsxColumns,
  sheetName: input?.value ?? '',
  timeZone: 'UTC',
})

const table = orderTable()
const ordersBox = document.querySelector<HTMLElement>('#orders')
ordersBox?.append(
  cellTable(
    ordersBox.dataset.caption ?? '',
    table[0]!,
    table.slice(1).map((row) => row.map((text) => ({ text }))),
  ),
)

let pending = 0
async function update(): Promise<void> {
  const name = sheetName(input?.value ?? '')
  const used = document.querySelector('#sheet-used')
  if (used) used.textContent = name
  document.querySelector('#xlsx-code')!.textContent =
    `await downloadXLSX(orders, 'orders.xlsx', {\n` +
    `  columns, // total: 'number', date: 'date', placed: 'datetime'\n` +
    `  sheetName: ${JSON.stringify(input?.value ?? '')}, // → ${JSON.stringify(name)}\n` +
    `  timeZone: 'UTC',\n` +
    `})`
  // The size of the file the button downloads; a later keystroke wins over a slower build.
  const run = ++pending
  const { size } = await toXLSX(orders, options())
  const target = document.querySelector('#file-size')
  if (run === pending && target) target.textContent = fill(t.fileSize, { bytes: size })
}

input?.addEventListener('input', () => void update())
document.querySelector('#download-xlsx')?.addEventListener('click', () => {
  void downloadXLSX(orders, 'orders.xlsx', options())
})
void update()
