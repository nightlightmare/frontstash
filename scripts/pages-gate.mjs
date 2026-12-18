// The release gate of the demo site (ADR 28): the site deploys only when no changesets are
// pending, so it never shows features npm does not have yet. Prints `deploy=true|false` for
// $GITHUB_OUTPUT (.github/workflows/pages.yml).
//
//   node scripts/pages-gate.mjs [changeset-dir]   default: .changeset
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Pending changesets in `dir`: every `*.md` except the README changesets writes. */
export function pendingChangesets(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .sort()
}

/** The output line for `dir`. */
export const gate = (dir) => `deploy=${pendingChangesets(dir).length === 0}`

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(gate(process.argv[2] ?? '.changeset'))
}
