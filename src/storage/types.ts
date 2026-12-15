import type { StashError } from '../shared/errors'
import type { StandardSchemaV1 } from './standard-schema'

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

export interface StoreOptions<S extends Record<string, unknown>> {
  /** Key prefix: values live under `"namespace:key"`. Must be non-empty and contain no `:`. */
  namespace: string
  /** Defaults to `'local'`. */
  backend?: Backend
  /** What to use when `'local'`/`'session'` is unavailable. Defaults to `'memory'`. */
  fallback?: 'memory' | 'none'
  /** The current data format version, stored in every record. Defaults to `1`. */
  version?: number
  /**
   * Upgrades one record written with an older `version`. Receives the record as
   * `{ [key]: oldValue }` and returns the store keys to save with the current version (usually
   * the same key; another key renames it). `undefined` deletes the record. A throw is reported as
   * `migration_failed` and the record is left alone. Without `migrate`, older records are deleted.
   */
  migrate?: (old: unknown, fromVersion: number) => Partial<S> | undefined
  /**
   * Turns the envelope `{ v, e, d }` into a string. Defaults to JSON that also keeps `Date`, `Map`,
   * `Set`, `BigInt` and `undefined` in objects.
   */
  serialize?: (v: unknown) => string
  /** Turns a stored string back into the envelope. Defaults to the inverse of the default `serialize`. */
  deserialize?: (s: string) => unknown
  /** What `set` does when the storage is full. Defaults to `'evict-expired'`. */
  onQuotaExceeded?: 'evict-expired' | 'evict-lru' | 'throw'
  /** Called for corrupt data, a full quota, an unavailable storage and failed migrations. */
  onError?: (err: StashError) => void
  /**
   * Per-key Standard Schema validators (Zod, Valibot, ArkType, …), checked on every read after
   * expiry and migration; keys without one are not checked. Invalid data is corrupt: `onError`
   * gets `StashError('corrupt')` with the issues as `cause`, and the entry reads as missing. The
   * schema's output is returned and never written back. Writes are not validated. Validators must
   * be synchronous. Without a type argument, `S` is inferred from this map.
   */
  schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }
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
  /**
   * Calls `cb` with the new value whenever `key` changes, through any store of this tab on the same
   * storage (`'local'`) or in another tab (`'other-tab'`, Web Storage only). Returns `unsubscribe`.
   */
  subscribe<K extends keyof S>(
    key: K,
    cb: (value: S[K] | undefined, source: 'local' | 'other-tab') => void,
  ): () => void
  /** The storage actually in use. */
  readonly backend: 'local' | 'session' | 'memory' | 'custom'
}

export interface AsyncStoreOptions<S extends Record<string, unknown>> extends Omit<
  StoreOptions<S>,
  'backend' | 'schema' | 'serialize' | 'deserialize'
> {
  /**
   * `'indexeddb'` (default) or `'memory'` (a private in-memory map). An unavailable IndexedDB uses
   * `fallback`.
   */
  backend?: 'indexeddb' | 'memory'
  /** The IndexedDB database name. Defaults to `'frontstash'`. */
  database?: string
  /**
   * Per-key Standard Schema validators, as in `createStore`, except that asynchronous validators
   * are awaited.
   */
  schema?: { [K in keyof S]?: StandardSchemaV1<unknown, S[K]> }
  /**
   * Compresses values with `deflate-raw` (`CompressionStream`) when their serialized form is at
   * least `minSize` UTF-8 bytes (`true`: 1024). Values are then stored as bytes made by
   * `serialize`, so `Blob`, `ArrayBuffer` and typed arrays are not supported (a top-level one
   * rejects `set` with a `TypeError`). Without `CompressionStream` values are stored uncompressed.
   * Records are decoded by their own flags, so turning this on or off keeps old records readable.
   */
  compress?: boolean | { minSize?: number }
  /**
   * Encrypts values with AES-GCM (WebCrypto) after `compress`, each with a random IV and bound to
   * its `"namespace:key"`. `key` is a `CryptoKey` for AES-GCM with `encrypt` and `decrypt` usages,
   * or a function returning one, called once on first use (a rejection is reported as
   * `unavailable` and retried on the next call). Like `compress`, values are stored as bytes made
   * by `serialize`. Fails closed: without `crypto.subtle` (an insecure context) `set` resolves
   * `false` with `onError('unavailable')`, and plaintext is never written. A wrong key or tampered
   * data is `corrupt`. Versions, expiry and LRU times stay in clear, so expiry works without the
   * key. Records written without encryption stay readable and are encrypted on their next write.
   * Protects data at rest only while the key is not stored with it; see the README.
   */
  encrypt?: { key: CryptoKey | (() => CryptoKey | Promise<CryptoKey>) }
  /**
   * Turns a value into a string before compression and encryption. Only used with `compress` or
   * `encrypt`. Defaults to JSON
   * that also keeps `Date`, `Map`, `Set`, `BigInt` and `undefined` in objects.
   */
  serialize?: (v: unknown) => string
  /** Turns a string made by `serialize` back into the value. Defaults to the inverse of the default `serialize`. */
  deserialize?: (s: string) => unknown
}

/**
 * `Store` over IndexedDB: the same methods, returning Promises. Values are stored as structured
 * clones, so `Blob`, `File`, `ArrayBuffer`, `Date`, `Map`, `Set` and `BigInt` are kept natively.
 */
export interface AsyncStore<S extends Record<string, unknown>> {
  get<K extends keyof S>(key: K): Promise<S[K] | undefined>
  get<K extends keyof S>(key: K, fallback: S[K]): Promise<S[K]>
  /** Rejects with the `DataCloneError` for a value that cannot be cloned (a function, a symbol). */
  set<K extends keyof S>(key: K, value: S[K], opts?: { ttl?: Ttl }): Promise<boolean>
  /**
   * Reads, calls the synchronous `fn` and writes under a lock, so concurrent updates of a key
   * (in this tab and, with Web Locks, in other tabs) never lose a change.
   */
  update<K extends keyof S>(
    key: K,
    fn: (prev: S[K] | undefined) => S[K],
    opts?: { ttl?: Ttl },
  ): Promise<boolean>
  remove(key: keyof S): Promise<void>
  has(key: keyof S): Promise<boolean>
  keys(): Promise<(keyof S)[]>
  /** Removes every key of this namespace and nothing else. */
  clear(): Promise<void>
  /** Removes the expired entries of this namespace and resolves with how many there were. */
  purgeExpired(): Promise<number>
  /**
   * Calls `cb` with the new value whenever `key` changes, through any store of this tab on the same
   * database (`'local'`) or in another tab (`'other-tab'`, IndexedDB only). Returns `unsubscribe`.
   */
  subscribe<K extends keyof S>(
    key: K,
    cb: (value: S[K] | undefined, source: 'local' | 'other-tab') => void,
  ): () => void
  /** The storage actually in use; a Promise because the database opens lazily. */
  readonly backend: Promise<'indexeddb' | 'memory'>
}
