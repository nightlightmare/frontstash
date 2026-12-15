// Storage operations run one after another on purpose: each depends on the previous one.
/* oxlint-disable no-await-in-loop */
import { StashError, type StashErrorCode } from '../shared/errors'
import { codec } from './codec'
import { isEnvelope, isExpired, ttlToMs, type Envelope } from './envelope'
import { isQuotaError } from './evict'
import { idb, type Kv } from './idb'
import type { AsyncStore, AsyncStoreOptions, Ttl } from './types'

const expiry = (ttl: Ttl | undefined, keep?: number): number | undefined =>
  ttl === undefined ? keep : Date.now() + ttlToMs(ttl)

/** A private in-memory `Kv` of structured clones, so values behave like IndexedDB ones. */
const memory = (): Kv => {
  const m = new Map<string, unknown>()
  return {
    get: async (k) => structuredClone(m.get(k)),
    put: async (k, v) => m.set(k, structuredClone(v)),
    del: async (k) => m.delete(k),
    all: async (prefix) => structuredClone([...m].filter(([k]) => k.startsWith(prefix))),
  }
}

/** The `Kv` of `fallback: 'none'`: always empty, every write fails; reported as `'indexeddb'`. */
const none = (): Kv => ({ ...memory(), name: '', put: () => Promise.reject() })

type Source = 'local' | 'other-tab'
type Sub = [s: Kv | undefined, k: string, notify: (source: Source) => void]

/**
 * Every async store subscription of this tab (the local bus, ADR 12). The callbacks only start a
 * read, so they never throw synchronously.
 */
const subs = new Set<Sub>()

/** The receiving channel of each IndexedDB `Kv`, open only while it has subscriptions (ADR 17). */
const rx = new Map<Kv, BroadcastChannel>()

const emit = (s: Kv, k: unknown, source: Source = 'local'): void => {
  for (const [ss, kk, notify] of subs) if (ss === s && kk === k) notify(source)
}

/** Tells other tabs that key `k` changed. */
const post = (s: Kv, k: string): void => {
  const own = rx.get(s)
  try {
    // A short-lived channel would be heard by this tab's own receiver: post through it instead.
    const c = own ?? new BroadcastChannel(`frontstash:${s.name}`)
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel
    c.postMessage({ k })
    if (!own) c.close()
  } catch {
    // No BroadcastChannel (Safari < 15.4): this tab's subscribers are still notified.
  }
}

/** Tells subscribers of this tab and, for IndexedDB, other tabs about a successful write. */
const changed = (s: Kv, k: string, ok: boolean): boolean => {
  if (ok) {
    emit(s, k)
    if (s.name) post(s, k)
  }
  return ok
}

const subscribe = (sub: Sub): void => {
  const s = sub[0]!
  subs.add(sub)
  if (s.name && !rx.has(s) && typeof BroadcastChannel == 'function') {
    const c = new BroadcastChannel(`frontstash:${s.name}`)
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- fewer bytes, one handler
    c.onmessage = (e: MessageEvent<{ k?: unknown } | null>) => emit(s, e.data?.k, 'other-tab')
    rx.set(s, c)
  }
}

const unsubscribe = (sub: Sub): void => {
  const s = sub[0]
  if (subs.delete(sub) && ![...subs].some(([ss]) => ss === s)) {
    rx.get(s!)?.close()
    rx.delete(s!)
  }
}

/** The in-tab queues of `update` when Web Locks are missing, by lock name. */
const queues = new Map<string, Promise<unknown>>()

/** Runs `fn` under the Web Lock `name`, or after the previous `fn` of this tab with that name. */
const locked = <T>(name: string, fn: () => Promise<T>): Promise<T> => {
  const locks = globalThis.navigator?.locks
  if (locks) return locks.request(name, fn)
  const p = (queues.get(name) ?? Promise.resolve()).then(fn)
  queues.set(
    name,
    p.catch(() => {}),
  )
  return p
}

/**
 * Creates a typed store over IndexedDB (ADR 17): the `createStore` API, asynchronous. Nothing is
 * opened until the first call, so it is safe to create stores at module level during SSR.
 */
export function createAsyncStore<S extends Record<string, unknown>>(
  opts: AsyncStoreOptions<S>,
): AsyncStore<S> {
  const {
    namespace,
    backend,
    database = 'frontstash',
    fallback,
    version = 1,
    migrate,
    onQuotaExceeded,
    onError,
    schema,
  } = opts
  if (!namespace || namespace.includes(':')) {
    throw new TypeError(`[frontstash] invalid namespace: "${namespace}"`)
  }
  const prefix = `${namespace}:`
  const lru = onQuotaExceeded === 'evict-lru'
  const [encode, decode] = codec(opts)
  let ready: Promise<Kv> | undefined

  /** Reports `code` for `what` (a key or a database) to `onError` and returns the error. */
  const report = (code: StashErrorCode, what: string, cause?: unknown): StashError => {
    const err = new StashError(code, what, { cause })
    onError?.(err)
    return err
  }

  // On first use, migrate every stale record at once, so a migration can also rename keys.
  const use = (): Promise<Kv> =>
    (ready ??= resolve().then(async (s) => {
      if (migrate) for (const [k, raw] of await all(s)) await read(s, k, false, raw)
      return s
    }))
  const resolve = async (): Promise<Kv> => {
    if (backend === 'memory') return memory()
    try {
      const s = idb(database)
      await s.open()
      return s
    } catch (err) {
      report('unavailable', database, err)
      return fallback === 'none' ? none() : memory()
    }
  }

  const full = (key: keyof S): string => prefix + (key as string)

  // A record from a newer version of the app is unreadable here, like corrupt data (ADR 11).
  const valid = (x: unknown): x is Envelope => isEnvelope(x) && x.v <= version

  /** `[key, record]` of this namespace; none when the database fails (reported). */
  const all = (s: Kv): Promise<[string, unknown][]> =>
    s.all(prefix).catch((err: unknown) => (report('unavailable', namespace, err), []))

  /** Removes `k`; `false` when the database failed (reported). */
  const del = (s: Kv, k: string): Promise<boolean> =>
    s.del(k).then(
      () => true,
      (err: unknown) => !report('unavailable', k, err),
    )

  /**
   * A live envelope (present, valid, unexpired, current version) and its value: the schema's
   * output, never written back (ADR 16). Expired entries are removed on the way, stale ones
   * migrated (ADR 11), then validated. `raw` is the record when the caller already has it.
   */
  const read = async (
    s: Kv,
    k: string,
    loud?: boolean,
    raw: unknown = s.get(k),
  ): Promise<[Envelope, unknown] | undefined> => {
    let env: unknown
    try {
      env = await raw
    } catch (err) {
      return void report('unavailable', k, err)
    }
    if (env === undefined) return
    if (!valid(env)) return void (loud && report('corrupt', k, env))
    const key = k.slice(prefix.length)
    if (isExpired(env, Date.now())) return void (await del(s, k))
    let d = env.d
    // Codec records are decoded by their own flags, whatever this store's options (ADR 18).
    if (env.c != null) {
      try {
        d = await decode(d, env.c, k)
      } catch (err) {
        // A key provider that failed is reported even by scans; anything else is corrupt data.
        return void (err instanceof StashError
          ? report('unavailable', k, err.cause)
          : loud && report('corrupt', k, err))
      }
    }
    if (env.v < version) {
      try {
        const patch: Record<string, unknown> = migrate?.({ [key]: d }, env.v) ?? {}
        for (const p of Object.keys(patch)) await write(s, prefix + p, patch[p], env.e)
        d = Object.hasOwn(patch, key) ? patch[key] : undefined
        if (d === undefined) return void (await del(s, k))
        env = pack(d, env.e)
      } catch (err) {
        return void report('migration_failed', k, err)
      }
    }
    const check = schema?.[key]
    if (check) {
      const r = await check['~standard'].validate(d)
      if (r.issues) return void (loud && report('corrupt', k, r.issues))
      d = r.value
    }
    return [env as Envelope, d]
  }

  const pack = (d: unknown, e?: number, c?: number): Envelope => {
    const env = { v: version } as Envelope
    // An expiry is a timestamp, never 0.
    if (e) env.e = e
    if (lru) env.a = Date.now()
    if (c != null) env.c = c
    env.d = d
    return env
  }

  const purge = async (s: Kv): Promise<number> => {
    let n = 0
    const now = Date.now()
    for (const [k, env] of await all(s))
      if (valid(env) && isExpired(env, now) && (await del(s, k))) n++
    return n
  }

  /** Removes the least recently used entry other than `keep`; `false` when there is none. */
  const dropOldest = async (s: Kv, keep: string): Promise<boolean> => {
    let oldest: string | undefined
    let min = Infinity
    for (const [k, env] of await all(s)) {
      if (k !== keep && valid(env) && (env.a ?? 0) < min) {
        min = env.a ?? 0
        oldest = k
      }
    }
    // Keys are never empty: they start with the prefix.
    return !!oldest && changed(s, oldest, await del(s, oldest))
  }

  const write = async (s: Kv, k: string, value: unknown, e?: number): Promise<boolean> => {
    if (value === undefined) return del(s, k)
    let d = value
    let c: number | undefined
    try {
      if (encode) [d, c] = await encode(value, k)
    } catch (err) {
      // A binary value under a codec rejects with a TypeError, like a DataCloneError; an
      // encryption that cannot run fails the write and writes nothing (ADR 18).
      if (!(err instanceof StashError)) throw err
      return !report('unavailable', k, err.cause)
    }
    const env = pack(d, e, c)
    for (let first = true; ; first = false) {
      try {
        await s.put(k, env)
        return true
      } catch (err) {
        // A value that cannot be cloned is a programmer error (ADR 17).
        if ((err as Error | undefined)?.name === 'DataCloneError') throw err
        if (!isQuotaError(err)) return !report('unavailable', k, err)
        if (onQuotaExceeded === 'throw') throw report('quota', k, err)
        if (!((first && (await purge(s)) > 0) || (lru && (await dropOldest(s, k))))) {
          return !report('quota', k, err)
        }
      }
    }
  }

  const store = {
    async get(key: keyof S, def?: unknown) {
      const k = full(key)
      const s = await use()
      const live = await read(s, k, true)
      if (!live) return def
      const [env, value] = live
      // Refresh the access time at most once a minute (ADR 9); recording the use is best effort.
      if (lru && Date.now() - (env.a ?? 0) > 60e3)
        await s.put(k, pack(env.d, env.e, env.c)).catch(() => {})
      return value
    },
    async set(key, value, o) {
      const k = full(key)
      const e = expiry(o?.ttl)
      const s = await use()
      return changed(s, k, await write(s, k, value, e))
    },
    update(key, fn, o) {
      const k = full(key)
      return locked(`frontstash:${database}:${k}`, async () => {
        const s = await use()
        const live = await read(s, k, true)
        return changed(s, k, await write(s, k, fn(live?.[1] as never), expiry(o?.ttl, live?.[0].e)))
      })
    },
    async remove(key) {
      const k = full(key)
      const s = await use()
      changed(s, k, await del(s, k))
    },
    has: async (key) => !!(await read(await use(), full(key), true)),
    async keys() {
      const s = await use()
      const out: string[] = []
      for (const [k, raw] of await all(s)) {
        if (await read(s, k, false, raw)) out.push(k.slice(prefix.length))
      }
      return out
    },
    async clear() {
      const s = await use()
      for (const [k] of await all(s)) changed(s, k, await del(s, k))
    },
    purgeExpired: async () => purge(await use()),
    subscribe(key, cb) {
      const sub: Sub = [
        undefined,
        full(key),
        (source) => void store.get(key).then((v) => cb(v as never, source)),
      ]
      let on = true
      void use().then((s) => {
        sub[0] = s
        if (on) subscribe(sub)
      })
      return () => {
        on = false
        unsubscribe(sub)
      }
    },
    get backend() {
      return use().then((s) => (s.name == null ? 'memory' : 'indexeddb'))
    },
  } as AsyncStore<S>
  return store
}
