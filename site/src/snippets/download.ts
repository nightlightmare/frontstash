import { toCSV, toCSVStream } from 'frontstash/csv'
import { copyToClipboard, downloadJSON, downloadZip, saveStream } from 'frontstash/download'

const rows = [{ id: 1, name: 'Иван Петров' }]

downloadJSON({ rows }, 'backup.json')

await downloadZip(
  [
    { name: 'orders.csv', data: toCSV(rows) },
    { name: 'orders.json', data: JSON.stringify(rows) },
  ],
  'export.zip',
)

// Call these from a click handler: the save picker and the clipboard need a user gesture.
const result = await saveStream(toCSVStream(rows), 'orders.csv', { mime: 'text/csv' })
console.log(result) // 'saved' | 'downloaded' | 'cancelled' | 'unsupported'

const ok = await copyToClipboard('npm i frontstash')
console.log(ok ? 'Copied' : 'Press Ctrl+C to copy')
