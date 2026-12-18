import { parseCSV } from 'frontstash/csv'

const input = document.querySelector<HTMLInputElement>('input[type=file]')

input?.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return
  // Encoding (BOM, UTF-8, windows-1251 or windows-1252) and delimiter are detected.
  const { rows, headers, delimiter, encoding } = parseCSV(await file.arrayBuffer())
  console.log(encoding, delimiter, headers, rows.slice(0, 10))
})
