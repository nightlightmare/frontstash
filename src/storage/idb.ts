/* oxlint-disable unicorn/prefer-add-event-listener, no-await-in-loop -- one handler per request
   (fewer bytes); the retry loop awaits on purpose */
// A minimal IndexedDB wrapper for `createAsyncStore` (ADR 17). One database per name, version 1,
// one object store `kv` with out-of-line string keys. Nothing here runs at import.

/** The async key-value storage behind an async store: IndexedDB or the memory stand-in. */
export interface Kv {
  /** The stored record, or `undefined`. */
  get(k: string): Promise<unknown>
  /** Stores a structured clone of `v`. */
  put(k: string, v: unknown): Promise<unknown>
  del(k: string): Promise<unknown>
  /** Every `[key, record]` whose key starts with `prefix`. */
  all(prefix: string): Promise<[string, unknown][]>
  /** The database name, for IndexedDB only: cross-tab messages and locks use it. */
  name?: string
}

type Op = (s: IDBObjectStore) => IDBRequest

/** One `Kv` per database name, shared by every store of this tab. */
const cache = new Map<string, Kv & { open(): Promise<IDBDatabase> }>()

/**
 * The IndexedDB-backed `Kv` of database `name`. Its connection opens lazily and is cached; it is
 * closed on `versionchange` and dropped on `close`; an `InvalidStateError` reopens once and retries.
 */
export const idb = (name: string): Kv & { open(): Promise<IDBDatabase> } =>
  cache.get(name) ?? connect(name)

function connect(name: string): Kv & { open(): Promise<IDBDatabase> } {
  let db: Promise<IDBDatabase> | undefined
  const open = (): Promise<IDBDatabase> =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      // Throws without `indexedDB` (SSR) or with a SecurityError (sandboxed, some private modes).
      const r = indexedDB.open(name, 1)
      // An open that does not settle in 3 s (blocked by another tab, or a hung Safari) is a failure.
      const timer = setTimeout(() => {
        reject(new DOMException('blocked', 'TimeoutError'))
        r.onsuccess = () => r.result.close()
      }, 3e3)
      r.onupgradeneeded = () => r.result.createObjectStore('kv')
      r.onsuccess = () => {
        clearTimeout(timer)
        const c = r.result
        c.onversionchange = () => {
          c.close()
          db = undefined
        }
        // Safari closes connections of background tabs ("connection lost").
        c.onclose = () => (db = undefined)
        resolve(c)
      }
      r.onerror = () => {
        clearTimeout(timer)
        reject(r.error)
      }
    }).catch((err: unknown) => {
      db = undefined
      throw err
    }))

  /** Runs `ops` in one transaction; resolves with their results once it has committed. */
  const run = async (mode: IDBTransactionMode, ...ops: Op[]): Promise<unknown[]> => {
    for (let retry = true; ; retry = false) {
      try {
        const c = await open()
        return await new Promise<unknown[]>((resolve, reject) => {
          const t = c.transaction('kv', mode)
          const s = t.objectStore('kv')
          const rs = ops.map((op) => op(s))
          t.oncomplete = () => resolve(rs.map((r) => r.result))
          // The request's error, or the transaction's (`QuotaExceededError` aborts it).
          t.onabort = t.onerror = () => reject(t.error ?? rs.find((r) => r.error)?.error)
        })
      } catch (err) {
        if (!retry || (err as Error | null)?.name !== 'InvalidStateError') throw err
        db = undefined
      }
    }
  }

  const one = async (mode: IDBTransactionMode, op: Op): Promise<unknown> => (await run(mode, op))[0]

  const kv = {
    name,
    open,
    get: (k: string) => one('readonly', (s) => s.get(k)),
    put: (k: string, v: unknown) => one('readwrite', (s) => s.put(v, k)),
    del: (k: string) => one('readwrite', (s) => s.delete(k)),
    async all(prefix: string): Promise<[string, unknown][]> {
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`)
      const [keys, values] = (await run(
        'readonly',
        (s) => s.getAllKeys(range),
        (s) => s.getAll(range),
      )) as [string[], unknown[]]
      return keys.map((k, i) => [k, values[i]])
    },
  }
  cache.set(name, kv)
  return kv
}
