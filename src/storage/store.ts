import { StashError, type StashErrorCode } from '../shared/errors'
import { isEnvelope, isExpired, ttlToMs, type Envelope } from './envelope'
import { isQuotaError } from './evict'
import { MemoryStorage } from './memory'
import { isStorageAvailable, webStorage } from './probe'
import type { StorageLike, Store, StoreOptions, Ttl } from './types'

type Kind = Store<Record<string, unknown>>['backend']

const expiry = (ttl: Ttl | undefined, keep?: number): number | undefined =>
  ttl === undefined ? keep : Date.now() + ttlToMs(ttl)

/**
 * Creates a typed store whose keys live under `"namespace:key"`. Nothing touches storage until
 * the first call, so it is safe to create stores at module level during SSR.
 */
export function createStore<S extends Record<string, unknown>>(opts: StoreOptions<S>): Store<S> {
  const {
    namespace,
    backend = 'local',
    fallback = 'memory',
    serialize = JSON.stringify,
    deserialize = JSON.parse,
    onQuotaExceeded = 'evict-expired',
    onError,
  } = opts
  if (!namespace || namespace.includes(':')) {
    throw new TypeError(`[frontstash] invalid namespace: "${namespace}"`)
  }
  const prefix = `${namespace}:`
  const lru = onQuotaExceeded === 'evict-lru'
  let resolved: [StorageLike | undefined, Kind] | undefined

  const report = (code: StashErrorCode, message: string, cause?: unknown): StashError => {
    const err = new StashError(code, message, { cause })
    onError?.(err)
    return err
  }

  const use = (): [StorageLike | undefined, Kind] => (resolved ??= resolve())
  const resolve = (): [StorageLike | undefined, Kind] => {
    if (typeof backend === 'object') return [backend, 'custom']
    if (backend === 'memory') return [new MemoryStorage(), 'memory']
    if (isStorageAvailable(backend)) return [webStorage(backend), backend]
    report('unavailable', `${backend}Storage is unavailable`)
    return fallback === 'memory' ? [new MemoryStorage(), 'memory'] : [undefined, backend]
  }

  const full = (key: keyof S): string => prefix + String(key)

  const own = (s: StorageLike): string[] => {
    const out: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(prefix)) out.push(k)
    }
    return out
  }

  /** The stored envelope; `undefined` when missing, `false` when corrupt (reported if `loud`). */
  const load = (s: StorageLike, k: string, loud?: boolean): Envelope | undefined | false => {
    let raw: string | null
    try {
      raw = s.getItem(k)
    } catch (err) {
      report('unavailable', `cannot read "${k}"`, err)
      return
    }
    if (raw === null) return
    let env: unknown
    try {
      env = deserialize(raw)
    } catch (err) {
      env = err
    }
    if (isEnvelope(env)) return env
    if (loud) report('corrupt', `corrupt data in "${k}"`, env)
    return false
  }

  /** A live (present, valid, unexpired) envelope. Expired entries are removed on the way. */
  const read = (k: string, loud?: boolean): Envelope | undefined => {
    const s = use()[0]
    const env = s && load(s, k, loud)
    if (!env) return
    if (isExpired(env, Date.now())) return void s!.removeItem(k)
    return env
  }

  const pack = (d: unknown, e?: number): Envelope => {
    const env = { v: 1 } as Envelope
    if (e !== undefined) env.e = e
    if (lru) env.a = Date.now()
    env.d = d
    return env
  }

  const purge = (s: StorageLike): number => {
    let n = 0
    const now = Date.now()
    for (const k of own(s)) {
      const env = load(s, k)
      if (env && isExpired(env, now)) {
        s.removeItem(k)
        n++
      }
    }
    return n
  }

  /** Removes the least recently used entry other than `keep`; `false` when there is none. */
  const dropOldest = (s: StorageLike, keep: string): boolean => {
    let oldest: string | undefined
    let min = Infinity
    for (const k of own(s)) {
      const env = k !== keep && load(s, k)
      if (env && (env.a ?? 0) < min) {
        min = env.a ?? 0
        oldest = k
      }
    }
    if (oldest !== undefined) s.removeItem(oldest)
    return oldest !== undefined
  }

  const write = (k: string, value: unknown, e?: number): boolean => {
    const s = use()[0]
    if (value === undefined) {
      s?.removeItem(k)
      return true
    }
    if (!s) {
      report('unavailable', `cannot write "${k}": no storage`)
      return false
    }
    const raw = serialize(pack(value, e))
    for (let first = true; ; first = false) {
      try {
        s.setItem(k, raw)
        return true
      } catch (err) {
        if (!isQuotaError(err)) {
          report('unavailable', `cannot write "${k}"`, err)
          return false
        }
        const message = `quota exceeded writing "${k}"`
        if (onQuotaExceeded === 'throw') throw report('quota', message, err)
        if (!((first && purge(s) > 0) || (lru && dropOldest(s, k)))) {
          report('quota', message, err)
          return false
        }
      }
    }
  }

  return {
    get(key: keyof S, def?: unknown) {
      const k = full(key)
      const env = read(k, true)
      if (!env) return def
      // Refresh the access time at most once a minute: fewer writes and cross-tab `storage` events.
      if (lru && Date.now() - (env.a ?? 0) > 60e3) {
        try {
          use()[0]!.setItem(k, serialize(pack(env.d, env.e)))
        } catch {
          // Recording the use is best effort.
        }
      }
      return env.d
    },
    set: (key, value, o) => write(full(key), value, expiry(o?.ttl)),
    update(key, fn, o) {
      const k = full(key)
      const env = read(k, true)
      return write(k, fn(env?.d as never), expiry(o?.ttl, env?.e))
    },
    remove: (key) => use()[0]?.removeItem(full(key)),
    has: (key) => !!read(full(key), true),
    keys() {
      const s = use()[0]
      return s
        ? own(s)
            .filter((k) => read(k))
            .map((k) => k.slice(prefix.length))
        : []
    },
    clear() {
      const s = use()[0]
      if (s) for (const k of own(s)) s.removeItem(k)
    },
    purgeExpired() {
      const s = use()[0]
      return s ? purge(s) : 0
    },
    get backend() {
      return use()[1]
    },
  } as Store<S>
}
