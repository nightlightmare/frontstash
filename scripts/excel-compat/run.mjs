// Excel compatibility check (docs/spec.md §6.4, ADR 14). Needs `pnpm build` and LibreOffice.
//   node scripts/excel-compat/run.mjs [outDir]             generate, convert and check
//   node scripts/excel-compat/run.mjs [outDir] --csv-only  only write the CSV and XLSX fixtures
// For each case, the built `frontstash/csv` writes the fixture as Excel in that locale would get
// it; LibreOffice headless converts it to XLSX with filter options mimicking that locale; SheetJS
// reads the XLSX back. A copy without the injection guard is a negative control: its formula must
// be evaluated, otherwise the check could not notice a missing guard.
// The built `frontstash/xlsx` also writes the fixture as `xlsx.xlsx`; LibreOffice converts it to
// CSV (formula-looking text must stay text) and that CSV back to XLSX, which is checked like the
// CSV runs (values, typed dates, no formulas).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { toCSV } from '../../dist/csv.js'
import { toXLSX } from '../../dist/xlsx.js'
import {
  CASES,
  checkWorkbook,
  checkXlsxCsv,
  columns,
  filterOptions,
  rows,
  sheetName,
  timeZone,
  xlsxExportOptions,
  xlsxImportOptions,
} from './cases.mjs'

const args = process.argv.slice(2)
const csvOnly = args.includes('--csv-only')
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'excel-compat-out')
const soffice = process.env.SOFFICE ?? 'soffice'
mkdirSync(out, { recursive: true })

/** Runs LibreOffice headless with a throwaway profile in `out`. */
const convert = (...options) =>
  execFileSync(
    soffice,
    [
      '--headless',
      '--norestore',
      `-env:UserInstallation=${pathToFileURL(join(out, '.lo-profile')).href}`,
      ...options,
      '--outdir',
      out,
    ],
    { stdio: 'inherit' },
  )

let failed = false
for (const c of CASES) {
  const files = { [c.name]: true, [`${c.name}-unguarded`]: false }
  for (const [name, injectionGuard] of Object.entries(files))
    writeFileSync(
      join(out, `${name}.csv`),
      toCSV(rows, { columns, locale: c.locale, injectionGuard, timeZone }),
    )
  if (csvOnly) continue

  convert(
    `--infilter=${filterOptions(c)}`,
    '--convert-to',
    'xlsx:Calc MS Excel 2007 XML',
    ...Object.keys(files).map((name) => join(out, `${name}.csv`)),
  )

  const errors = checkWorkbook(readFileSync(join(out, `${c.name}.xlsx`)))
  const control = checkWorkbook(readFileSync(join(out, `${c.name}-unguarded.xlsx`)))
  if (!control.some((e) => e.startsWith('D2:') && e.includes('formula')))
    errors.push(
      `negative control: the unguarded =SUM(...) was not evaluated (${control.join('; ')})`,
    )
  for (const e of errors) console.error(`✗ ${c.name}: ${e}`)
  if (errors.length === 0) console.log(`✓ ${c.name}: ${filterOptions(c)}`)
  failed ||= errors.length > 0
}
const book = await toXLSX(rows, { columns, timeZone, sheetName })
writeFileSync(join(out, 'xlsx.xlsx'), new Uint8Array(await book.arrayBuffer()))
if (!csvOnly) {
  // XLSX → CSV (`xlsx.csv`), then that CSV, renamed so the original is kept, back to XLSX.
  convert('--convert-to', `csv:${xlsxExportOptions}`, join(out, 'xlsx.xlsx'))
  const csv = readFileSync(join(out, 'xlsx.csv'), 'utf8')
  writeFileSync(join(out, 'xlsx-back.csv'), csv)
  convert(
    `--infilter=${xlsxImportOptions}`,
    '--convert-to',
    'xlsx:Calc MS Excel 2007 XML',
    join(out, 'xlsx-back.csv'),
  )
  const errors = [...checkXlsxCsv(csv), ...checkWorkbook(readFileSync(join(out, 'xlsx-back.xlsx')))]
  for (const e of errors) console.error(`✗ xlsx: ${e}`)
  if (errors.length === 0) console.log(`✓ xlsx: ${xlsxExportOptions}`)
  failed ||= errors.length > 0
}
console.log(csvOnly ? `CSV and XLSX fixtures written to ${out}` : `Files in ${out}`)
if (failed) process.exit(1)
