// The context7.json checker (ADR 29, docs/design/promo.md Q35).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkContext7 } from '../scripts/check-context7.mjs'

const valid = {
  $schema: 'https://context7.com/schema/context7.json',
  projectTitle: 'frontstash',
  description: 'Typed browser storage.',
  excludeFolders: ['src', 'test'],
  excludeFiles: ['CHANGELOG.md'],
  rules: ['Import from subpaths.'],
}
const exists = (path: string): boolean => ['src', 'test'].includes(path)

describe('checkContext7', () => {
  it('accepts a valid file, also with the claim fields', () => {
    expect(checkContext7(valid, exists)).toEqual([])
    const claimed = {
      ...valid,
      url: 'https://context7.com/nightlightmare/frontstash',
      public_key: 'pk_abc',
      branch: 'main',
      folders: [],
      includeExtensions: ['.md'],
      previousVersions: [],
    }
    expect(checkContext7(claimed, exists)).toEqual([])
  })

  it('rejects a rule longer than 255 characters and more than 50 rules', () => {
    expect(checkContext7({ ...valid, rules: ['x'.repeat(256)] }, exists)).toEqual([
      'rule 1 is 256 characters, at most 255',
    ])
    expect(checkContext7({ ...valid, rules: ['x'.repeat(255)] }, exists)).toEqual([])
    expect(
      checkContext7({ ...valid, rules: Array.from({ length: 51 }, () => 'x') }, exists),
    ).toEqual(['51 rules, at most 50 are allowed'])
  })

  it('rejects unknown keys and wrong types', () => {
    expect(checkContext7({ ...valid, title: 'x' }, exists)).toEqual(['unknown key "title"'])
    expect(checkContext7({ ...valid, rules: 'x', branch: 1 }, exists)).toEqual([
      'branch must be a string',
      'rules must be an array of strings',
    ])
    expect(checkContext7([], exists)).toEqual(['not a JSON object'])
    expect(checkContext7(null, exists)).toEqual(['not a JSON object'])
  })

  it('rejects a missing folder', () => {
    expect(checkContext7({ ...valid, excludeFolders: ['src', 'docs/missing'] }, exists)).toEqual([
      'excludeFolders entry "docs/missing" does not exist',
    ])
  })

  it('enforces the title and description limits and the public key prefix', () => {
    const { projectTitle: _, ...untitled } = valid
    expect(checkContext7(untitled, exists)).toEqual(['projectTitle is required'])
    expect(
      checkContext7(
        { ...valid, projectTitle: 'x'.repeat(101), description: 'x'.repeat(501), public_key: 'k' },
        exists,
      ),
    ).toEqual([
      'projectTitle is longer than 100 characters',
      'description is longer than 500 characters',
      'public_key must start with pk_',
    ])
  })

  it('passes on the committed context7.json', () => {
    const config: unknown = JSON.parse(
      readFileSync(new URL('../context7.json', import.meta.url), 'utf8'),
    )
    expect(checkContext7(config, () => true)).toEqual([])
  })
})
