// The storage page's migration panel (docs/design/promo.md Q16, ADR 11): version 1 of an app
// saved `profile` as `{ name }`; version 2 splits it into `{ first, last }`.
import { createStore, type Store } from 'frontstash/storage'

export const MIGRATION_NAMESPACE = 'frontstash-demo-migration'

/** The full storage key of the demo record. */
export const PROFILE_KEY: string = `${MIGRATION_NAMESPACE}:profile`

export interface ProfileV1 {
  name: string
}

export interface Profile {
  first: string
  last: string
}

export interface SchemaV2 extends Record<string, unknown> {
  profile: Profile
}

/** The value version 1 saved. */
export const V1_PROFILE: ProfileV1 = { name: 'Ada King Lovelace' }

/** The record version 1 wrote, in the store's envelope format (`v` version, `d` data). */
export const v1Envelope = (): string => JSON.stringify({ v: 1, d: V1_PROFILE })

/**
 * Upgrades a version 1 record: `{ profile: { name } }` → `{ profile: { first, last } }`, the first
 * word being the first name. Anything else is dropped (`undefined` deletes the record).
 */
export function migrateProfile(old: unknown, fromVersion: number): Partial<SchemaV2> | undefined {
  const v1 = (old as { profile?: Partial<ProfileV1> } | null)?.profile
  if (fromVersion !== 1 || typeof v1?.name !== 'string') return undefined
  const [first = '', ...rest] = v1.name.trim().split(/\s+/)
  return { profile: { first, last: rest.join(' ') } }
}

/** The version 2 store; opening it migrates every older record of the namespace once. */
export const openV2 = (backend?: Parameters<typeof createStore>[0]['backend']): Store<SchemaV2> =>
  createStore<SchemaV2>({
    namespace: MIGRATION_NAMESPACE,
    version: 2,
    migrate: migrateProfile,
    ...(backend ? { backend } : {}),
  })
