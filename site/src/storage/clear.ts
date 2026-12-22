// "Clear demo data" (docs/design/promo.md Q31): nightlightmare.github.io is shared by every project
// site, so the demo removes only its own keys and its own IndexedDB database.
import type { StorageLike } from 'frontstash/storage'

/** Every key and namespace of the demo starts with this; so does the IndexedDB database name. */
export const DEMO_PREFIX = 'frontstash-demo'

/** The demo's IndexedDB database. */
export const DEMO_DATABASE = 'frontstash-demo'

/** Removes the keys of `storage` that start with `frontstash-demo` and returns them. */
export function clearDemoKeys(storage: StorageLike): string[] {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k?.startsWith(DEMO_PREFIX)) keys.push(k)
  }
  for (const k of keys) storage.removeItem(k)
  return keys
}

/**
 * Deletes an IndexedDB database. Open connections of frontstash close on `versionchange`, so the
 * deletion is not blocked by this tab. Resolves either way; never rejects.
 */
export const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(name)
      request.addEventListener('success', () => resolve())
      request.addEventListener('error', () => resolve())
    } catch {
      resolve()
    }
  })
