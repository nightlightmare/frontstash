/* oxlint-disable unicorn/prefer-add-event-listener -- mirrors src/storage/idb.ts */
// Test helpers for the async store: a fresh fake IndexedDB per test and raw record access.
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'

/** Installs an empty fake `indexedDB` (and `IDBKeyRange`) as globals. */
export function fakeIndexedDB(): IDBFactory {
  const factory = new IDBFactory()
  vi.stubGlobal('indexedDB', factory)
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  return factory
}

/**
 * A fresh module instance of `createAsyncStore`: connection caches, the local bus and the
 * receiving channels are module state.
 */
export async function freshCreateAsyncStore(): Promise<typeof Create> {
  vi.resetModules()
  return (await import('../../src/storage/async-store')).createAsyncStore
}

/** Runs `op` against the `kv` object store of `database` through a separate connection. */
export function inDb<T>(
  op: (s: IDBObjectStore) => IDBRequest<T>,
  mode: IDBTransactionMode = 'readwrite',
  database = 'frontstash',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(database, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const db = r.result
      const t = db.transaction('kv', mode)
      const req = op(t.objectStore('kv'))
      t.oncomplete = () => {
        db.close()
        resolve(req.result)
      }
      t.onabort = () => reject(t.error)
    }
  })
}

/** The raw record stored under `k`. */
export const raw = (k: string, database?: string): Promise<unknown> =>
  inDb((s) => s.get(k), 'readonly', database)

/** Stores `record` under `k` as is. */
export const putRaw = (k: string, record: unknown, database?: string): Promise<unknown> =>
  inDb((s) => s.put(record, k), 'readwrite', database)

/** Every key in the database. */
export const allKeys = (database?: string): Promise<IDBValidKey[]> =>
  inDb((s) => s.getAllKeys(), 'readonly', database)

/**
 * Limits the fake database to `max` characters of JSON (keys + records), like a real quota.
 * `error` is thrown by `put`, or, with `abort`, set as the error of the aborted transaction (how
 * browsers report a full disk).
 */
export function limitQuota(
  max: number,
  { error = 'QuotaExceededError', abort = false }: { error?: string; abort?: boolean } = {},
): void {
  const sizes = new Map<unknown, number>()
  const { put, delete: del } = IDBObjectStore.prototype
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    const size =
      String(key).length +
      JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? 0 : v)).length
    let used = size - (sizes.get(key) ?? 0)
    for (const n of sizes.values()) used += n
    if (used > max) {
      if (!abort) throw new DOMException('full', error)
      const r = put.call(this, value, key)
      // fake-indexeddb's internal abort with an error name, as a browser's full disk does.
      // oxlint-disable-next-line no-underscore-dangle
      ;(this.transaction as unknown as { _abort(name: string): void })._abort(error)
      return r
    }
    sizes.set(key, size)
    return put.call(this, value, key)
  })
  vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
    this: IDBObjectStore,
    key: IDBValidKey | IDBKeyRange,
  ) {
    sizes.delete(key)
    return del.call(this, key)
  })
}

type Reported = { code: string; cause?: unknown; message: string }

/** Collects the errors passed to `onError`. */
export function errors(): {
  seen: Reported[]
  codes: () => string[]
  onError: (e: Reported) => void
} {
  const seen: Reported[] = []
  return {
    seen,
    codes: () => seen.map((e) => e.code),
    onError: (e) => void seen.push(e),
  }
}
