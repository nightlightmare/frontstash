import { StashError, type StashErrorCode } from '../shared/errors'
import { deserialize as fromJSON, serialize as toJSON } from '../shared/serialize'
import { isEnvelope, isExpired, ttlToMs, type Envelope } from './envelope'
import { isQuotaError } from './evict'
import { emit, listen } from './events'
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
    fallback,
    version = 1,
    migrate,
    serialize = toJSON,
    deserialize = fromJSON,
    onQuotaExceeded,
    onError,
    schema,
  } = opts
  if (!namespace || namespace.includes(':')) {
    throw new TypeError(`[frontstash] invalid namespace: "${namespace}"`)
  }
  const prefix = `${namespace}:`
  const lru = onQuotaExceeded === 'evict-lru'
  let resolved: [StorageLike | undefined, Kind] | undefined

  /** Reports `code` for `what` (a key or a storage) to `onError` and returns the error. */
  const report = (code: StashErrorCode, what: string, cause?: unknown): StashError => {
    const err = new StashError(code, what, { cause })
    onError?.(err)
    return err
  }

  // On first use, migrate every stale record at once, so a migration can also rename keys.
  const use = (): [StorageLike | undefined, Kind] => {
    if (!resolved) {
      resolved = resolve()
      const s = resolved[0]
      if (migrate) for (const k of own(s)) read(k)
    }
    return resolved
  }
  const resolve = (): [StorageLike | undefined, Kind] => {
    if (typeof backend === 'object') return [backend, 'custom']
    if (backend === 'memory') return [new MemoryStorage(), 'memory']
    if (isStorageAvailable(backend)) return [webStorage(backend), backend]
    report('unavailable', `${backend}Storage`)
    return fallback !== 'none' ? [new MemoryStorage(), 'memory'] : [undefined, backend]
  }

  const full = (key: keyof S): string => prefix + (key as string)

  /** The full keys of this namespace; none without a storage (`i < undefined` is false). */
  const own = (s: StorageLike | undefined): string[] => {
    const out: string[] = []
    for (let i = 0; i < (s?.length as number); i++) {
      const k = s!.key(i)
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
      report('unavailable', k, err)
      return
    }
    if (raw === null) return
    let env: unknown
    try {
      env = deserialize(raw)
    } catch (err) {
      env = err
    }
    // A record from a newer version of the app is unreadable here, like corrupt data (ADR 11).
    if (isEnvelope(env) && env.v <= version) return env
    if (loud) report('corrupt', k, env)
    return false
  }

  /** The value of the last `read`: the schema's output, never written back (ADR 16). */
  let output: unknown

  /**
   * A live (present, valid, unexpired, current version) envelope; its value is left in `output`.
   * Expired entries are removed on the way, stale ones migrated (ADR 11), then validated (ADR 16).
   */
  const read = (k: string, loud?: boolean): Envelope | undefined => {
    const s = use()[0]
    let env = s && load(s, k, loud)
    if (!env) return
    const key = k.slice(prefix.length)
    if (isExpired(env, Date.now())) env = void s!.removeItem(k)
    else if (env.v < version) {
      try {
        const patch: Record<string, unknown> = migrate?.({ [key]: env.d }, env.v) ?? {}
        for (const p of Object.keys(patch)) write(prefix + p, patch[p], env.e)
        const d = Object.hasOwn(patch, key) ? patch[key] : undefined
        env = d === undefined ? void s!.removeItem(k) : pack(d, env.e)
      } catch (err) {
        env = void report('migration_failed', k, err)
      }
    }
    output = env?.d
    const check = env && schema?.[key]
    if (check) {
      const r = check['~standard'].validate(output)
      if (r instanceof Promise)
        throw new TypeError('[frontstash] async schema: use createAsyncStore')
      if (r.issues) env = void (loud && report('corrupt', k, r.issues))
      else output = r.value
    }
    return env
  }

  const pack = (d: unknown, e?: number): Envelope => {
    const env = { v: version } as Envelope
    // An expiry is a timestamp, never 0.
    if (e) env.e = e
    if (lru) env.a = Date.now()
    env.d = d
    return env
  }

  const purge = (s: StorageLike | undefined): number => {
    let n = 0
    const now = Date.now()
    for (const k of own(s)) {
      const env = load(s!, k)
      if (env && isExpired(env, now)) {
        s!.removeItem(k)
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
    // Keys are never empty: they start with the prefix.
    if (!oldest) return false
    s.removeItem(oldest)
    emit(s, oldest)
    return true
  }

  const write = (k: string, value: unknown, e?: number): boolean => {
    const s = use()[0]
    if (value === undefined) {
      s?.removeItem(k)
      return true
    }
    if (!s) {
      report('unavailable', k)
      return false
    }
    const raw = serialize(pack(value, e))
    for (let first = true; ; first = false) {
      try {
        s.setItem(k, raw)
        return true
      } catch (err) {
        if (!isQuotaError(err)) {
          report('unavailable', k, err)
          return false
        }
        if (onQuotaExceeded === 'throw') throw report('quota', k, err)
        if (!((first && purge(s) > 0) || (lru && dropOldest(s, k)))) {
          report('quota', k, err)
          return false
        }
      }
    }
  }

  /** Tells subscribers of this tab about a successful write. */
  const changed = (k: string, ok: boolean): boolean => {
    if (ok) emit(use()[0], k)
    return ok
  }

  const store = {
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
      return output
    },
    set: (key, value, o) => changed(full(key), write(full(key), value, expiry(o?.ttl))),
    update(key, fn, o) {
      const k = full(key)
      const env = read(k, true)
      return changed(k, write(k, fn((env && output) as never), expiry(o?.ttl, env?.e)))
    },
    remove(key) {
      const k = full(key)
      const s = use()[0]
      s?.removeItem(k)
      changed(k, !!s)
    },
    has: (key) => !!read(full(key), true),
    keys() {
      return own(use()[0])
        .filter((k) => read(k))
        .map((k) => k.slice(prefix.length))
    },
    clear() {
      const s = use()[0]
      for (const k of own(s)) {
        s!.removeItem(k)
        emit(s, k)
      }
    },
    purgeExpired() {
      return purge(use()[0])
    },
    subscribe: (key, cb) =>
      listen(use()[0], full(key), (source) => cb(store.get(key) as never, source)),
    get backend() {
      return use()[1]
    },
  } as Store<S>
  return store
}
