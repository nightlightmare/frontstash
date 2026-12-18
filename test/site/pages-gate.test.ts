import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { gate, pendingChangesets } from '../../scripts/pages-gate.mjs'

const dirs: string[] = []
/** A fixture `.changeset` directory with the given files. */
const fixture = (...files: string[]): string => {
  const root = mkdtempSync(join(tmpdir(), 'frontstash-gate-'))
  dirs.push(root)
  const dir = join(root, '.changeset')
  mkdirSync(dir)
  for (const name of files) writeFileSync(join(dir, name), '---\n"frontstash": minor\n---\n\nx\n')
  return dir
}
const run = (dir: string): string =>
  execFileSync(process.execPath, ['scripts/pages-gate.mjs', dir], { encoding: 'utf8' })
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('pages gate', () => {
  it('deploys with no changeset directory', () => {
    expect(gate(join(tmpdir(), 'frontstash-gate-missing'))).toBe('deploy=true')
  })

  it('deploys with only the README and config', () => {
    const dir = fixture('README.md', 'config.json')
    expect(pendingChangesets(dir)).toEqual([])
    expect(gate(dir)).toBe('deploy=true')
  })

  it('does not deploy with a pending changeset', () => {
    const dir = fixture('README.md', 'config.json', 'brave-cats-sing.md')
    expect(pendingChangesets(dir)).toEqual(['brave-cats-sing.md'])
    expect(gate(dir)).toBe('deploy=false')
  })

  it('prints the output line when run as a script', () => {
    expect(run(fixture('README.md'))).toBe('deploy=true\n')
    expect(run(fixture('README.md', 'a.md'))).toBe('deploy=false\n')
  })
})
