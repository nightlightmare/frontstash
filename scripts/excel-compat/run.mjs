// Excel compatibility check (docs/spec.md §6.4, ADR 14). Needs `pnpm build` and LibreOffice.
//   node scripts/excel-compat/run.mjs [outDir]             generate, convert and check
//   node scripts/excel-compat/run.mjs [outDir] --csv-only  only write the CSV fixtures
// For each case, the built `frontstash/csv` writes the fixture as Excel in that locale would get
// it; LibreOffice headless converts it to XLSX with filter options mimicking that locale; SheetJS
// reads the XLSX back. A copy without the injection guard is a negative control: its formula must
// be evaluated, otherwise the check could not notice a missing guard.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { toCSV } from '../../dist/csv.js'
import { CASES, checkWorkbook, columns, filterOptions, rows, timeZone } from './cases.mjs'

const args = process.argv.slice(2)
const csvOnly = args.includes('--csv-only')
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'excel-compat-out')
const soffice = process.env.SOFFICE ?? 'soffice'
mkdirSync(out, { recursive: true })

let failed = false
for (const c of CASES) {
  const files = { [c.name]: true, [`${c.name}-unguarded`]: false }
  for (const [name, injectionGuard] of Object.entries(files))
    writeFileSync(
      join(out, `${name}.csv`),
      toCSV(rows, { columns, locale: c.locale, injectionGuard, timeZone }),
    )
  if (csvOnly) continue

  execFileSync(
    soffice,
    [
      '--headless',
      '--norestore',
      `-env:UserInstallation=${pathToFileURL(join(out, '.lo-profile')).href}`,
      `--infilter=${filterOptions(c)}`,
      '--convert-to',
      'xlsx:Calc MS Excel 2007 XML',
      '--outdir',
      out,
      ...Object.keys(files).map((name) => join(out, `${name}.csv`)),
    ],
    { stdio: 'inherit' },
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
console.log(csvOnly ? `CSV fixtures written to ${out}` : `Files in ${out}`)
if (failed) process.exit(1)
