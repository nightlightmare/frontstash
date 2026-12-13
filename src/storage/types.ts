import type { StashError } from '../shared/errors'

/** The subset of the Web Storage API a store needs. `localStorage` and `sessionStorage` match it. */
export interface StorageLike {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
  key(i: number): string | null
  readonly length: number
}

/** Where a store keeps its data: a Web Storage, a private in-memory map, or your own storage. */
export type Backend = 'local' | 'session' | 'memory' | StorageLike

/** Time to live: milliseconds, or a number with a unit (`'30s'`, `'15m'`, `'2h'`, `'7d'`). */
export type Ttl = number | `${number}${'s' | 'm' | 'h' | 'd'}`

// oxlint-disable-next-line no-unused-vars -- `S` types `migrate` from v0.3; kept so `StoreOptions<S>` matches the spec
export interface StoreOptions<S extends Record<string, unknown>> {
  /** Key prefix: values live under `"namespace:key"`. Must be non-empty and contain no `:`. */
  namespace: string
  /** Defaults to `'local'`. */
  backend?: Backend
  /** What to use when `'local'`/`'session'` is unavailable. Defaults to `'memory'`. */
  fallback?: 'memory' | 'none'
  /** Turns the envelope `{ v, e, d }` into a string. Defaults to `JSON.stringify`. */
  serialize?: (v: unknown) => string
  /** Turns a stored string back into the envelope. Defaults to `JSON.parse`. */
  deserialize?: (s: string) => unknown
  /** What `set` does when the storage is full. Defaults to `'evict-expired'`. */
  onQuotaExceeded?: 'evict-expired' | 'evict-lru' | 'throw'
  /** Called for corrupt data, a full quota and an unavailable storage. */
  onError?: (err: StashError) => void
}

export interface Store<S extends Record<string, unknown>> {
  get<K extends keyof S>(key: K): S[K] | undefined
  get<K extends keyof S>(key: K, fallback: S[K]): S[K]
  set<K extends keyof S>(key: K, value: S[K], opts?: { ttl?: Ttl }): boolean
  update<K extends keyof S>(
    key: K,
    fn: (prev: S[K] | undefined) => S[K],
    opts?: { ttl?: Ttl },
  ): boolean
  remove(key: keyof S): void
  has(key: keyof S): boolean
  keys(): (keyof S)[]
  /** Removes every key of this namespace and nothing else. */
  clear(): void
  /** Removes the expired entries of this namespace and returns how many there were. */
  purgeExpired(): number
  /** The storage actually in use. */
  readonly backend: 'local' | 'session' | 'memory' | 'custom'
}
