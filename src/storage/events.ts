import { getWindow } from '../shared/env'

export type Source = 'local' | 'other-tab'
/** `s` identifies the storage: a Web Storage, a `StorageLike`, or an async store's `Kv`. */
type Sub = [s: unknown, k: string, cb: (source: Source) => void]

/** Every subscription of this tab, across stores: the local bus. */
const subs = new Set<Sub>()

/**
 * Tells the subscribers of key `k` (every key when `null`) of storage `s` that it changed.
 * A throwing subscriber does not stop the others; its error is rethrown asynchronously.
 */
export function emit(s: unknown, k: string | null, source?: Source): void {
  // A copy: callbacks may (un)subscribe while we iterate.
  // oxlint-disable-next-line unicorn/no-useless-spread -- the copy is the point
  for (const [ss, kk, cb] of [...subs]) {
    if (ss === s && (!k || k === kk)) {
      try {
        cb(source ?? 'local')
      } catch (err) {
        setTimeout(() => {
          throw err
        })
      }
    }
  }
}

// `storage` fires in every other tab of the origin; `key` is `null` after `clear()`.
const onStorage = (e: StorageEvent): void => emit(e.storageArea, e.key, 'other-tab')

/** Subscribes to key `k` of storage `s`; listens to `storage` events while anyone is subscribed. */
export function listen(s: unknown, k: string, cb: (source: Source) => void): () => void {
  const sub: Sub = [s, k, cb]
  subs.add(sub)
  getWindow()?.addEventListener('storage', onStorage)
  return () => {
    subs.delete(sub)
    if (!subs.size) getWindow()?.removeEventListener('storage', onStorage)
  }
}
