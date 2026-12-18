// Validates context7.json against Context7's documented limits (ADR 29, docs/design/promo.md Q35):
// known keys only, projectTitle ≤ 100, description ≤ 500, ≤ 50 rules of ≤ 255 characters, and
// every excludeFolders entry exists. Context7 drops all rules when one is rejected.
//
//   node scripts/check-context7.mjs   (part of `pnpm check:docs`)
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// https://context7.com/schema/context7.json; `url` and `public_key` come from claiming the library.
const STRINGS = ['$schema', 'projectTitle', 'description', 'branch', 'url', 'public_key']
const LISTS = ['folders', 'excludeFolders', 'excludeFiles', 'includeExtensions', 'rules']
const KNOWN = new Set([...STRINGS, ...LISTS, 'previousVersions'])
// Folders the promo design adds with the docs site (slice 01, ADR 29): excluded before they exist,
// so the site is never indexed. Once they exist this list changes nothing.
const PLANNED = new Set(['site', 'e2e-site'])

/**
 * Returns the problems of a parsed context7.json; `exists(path)` tells whether a folder of the
 * repo exists.
 */
export function checkContext7(config, exists) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return ['not a JSON object']
  const errors = []
  for (const key of Object.keys(config)) if (!KNOWN.has(key)) errors.push(`unknown key "${key}"`)
  for (const key of STRINGS)
    if (key in config && typeof config[key] !== 'string') errors.push(`${key} must be a string`)
  for (const key of LISTS)
    if (
      key in config &&
      !(Array.isArray(config[key]) && config[key].every((v) => typeof v === 'string'))
    )
      errors.push(`${key} must be an array of strings`)
  if (errors.length) return errors

  const { projectTitle = '', description = '', rules = [], excludeFolders = [] } = config
  if (!projectTitle) errors.push('projectTitle is required')
  if (projectTitle.length > 100) errors.push('projectTitle is longer than 100 characters')
  if (description.length > 500) errors.push('description is longer than 500 characters')
  if (rules.length > 50) errors.push(`${rules.length} rules, at most 50 are allowed`)
  rules.forEach((rule, i) => {
    if (rule.length > 255) errors.push(`rule ${i + 1} is ${rule.length} characters, at most 255`)
  })
  for (const folder of excludeFolders)
    if (!exists(folder)) errors.push(`excludeFolders entry "${folder}" does not exist`)
  if (config.public_key !== undefined && !config.public_key.startsWith('pk_'))
    errors.push('public_key must start with pk_')
  return errors
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url)
  const errors = checkContext7(
    JSON.parse(readFileSync(new URL('context7.json', root), 'utf8')),
    (path) => PLANNED.has(path) || existsSync(new URL(path, root)),
  )
  if (errors.length) {
    console.error(`context7.json:\n${errors.map((e) => `  - ${e}`).join('\n')}`)
    process.exit(1)
  }
  console.log('context7.json ok')
}
