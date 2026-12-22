// The storage page's quota panel (docs/design/promo.md Q16, Q31): stores over an in-page
// `StorageLike` with a tiny quota, so the demo shows `evict-expired`, `evict-lru` and
// `onError('quota')` without ever filling the real `localStorage` that every project site on
// nightlightmare.github.io shares.
import { createStore, type StorageLike } from 'frontstash/storage'

/** The fake quota: keys and values together may hold this many characters. */
export const QUOTA = 4096

/** The namespace of the quota demo's stores. */
export const QUOTA_NAMESPACE = 'frontstash-demo-quota'

/**
 * An in-memory `StorageLike` that throws a `QuotaExceededError` `DOMException`, as browsers do,
 * once its keys and values would exceed `quota` characters. A failed write changes nothing.
 */
export class FakeQuotaStorage implements StorageLike {
  readonly quota: number
  readonly #items = new Map<string, string>()

  constructor(quota: number = QUOTA) {
    this.quota = quota
  }

  get length(): number {
    return this.#items.size
  }

  /** Characters in use: every key plus its value. */
  get used(): number {
    let n = 0
    for (const [k, v] of this.#items) n += k.length + v.length
    return n
  }

  key(i: number): string | null {
    return [...this.#items.keys()][i] ?? null
  }

  getItem(k: string): string | null {
    return this.#items.get(k) ?? null
  }

  setItem(k: string, v: string): void {
    const value = String(v)
    const old = this.#items.get(k)
    const used =
      this.used - (old === undefined ? 0 : k.length + old.length) + k.length + value.length
    if (used > this.quota) {
      throw new DOMException(
        `Setting "${k}" exceeded the quota of ${this.quota} characters.`,
        'QuotaExceededError',
      )
    }
    this.#items.set(k, value)
  }

  removeItem(k: string): void {
    this.#items.delete(k)
  }

  /** The keys in insertion order. */
  keys(): string[] {
    return [...this.#items.keys()]
  }
}

/** One run of the quota panel. Keys are the store's keys, without the namespace. */
export interface QuotaRun {
  /** The keys and characters in use before the last write. */
  before: { keys: string[]; used: number }
  /** The key of the write that hits the quota and its value's length. */
  write: { key: string; size: number }
  /** What that `set` returned. */
  ok: boolean
  /** The keys the store removed to make room. */
  removed: string[]
  /** The keys and characters in use afterwards. */
  after: { keys: string[]; used: number }
  /** The `StashError` codes `onError` received. */
  errors: string[]
}

export type QuotaScenario = 'evict-expired' | 'evict-lru' | 'quota'

const short = (k: string): string => k.slice(QUOTA_NAMESPACE.length + 1)
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Fills a fresh 4 KB storage with three 1 000-character entries, then writes one that does not
 * fit:
 * - `evict-expired` (the default policy): the three entries had a 1 ms TTL and are gone, so the
 *   write succeeds;
 * - `evict-lru`: the least recently used entry is dropped until the write fits;
 * - `quota`: the default policy, but nothing has expired: `set` returns `false` and `onError`
 *   gets `quota`.
 */
export async function runQuotaScenario(scenario: QuotaScenario): Promise<QuotaRun> {
  const storage = new FakeQuotaStorage()
  const errors: string[] = []
  const store = createStore<Record<string, string>>({
    namespace: QUOTA_NAMESPACE,
    backend: storage,
    ...(scenario === 'evict-lru' ? { onQuotaExceeded: 'evict-lru' as const } : {}),
    onError: (err) => errors.push(err.code),
  })
  const expiring = scenario === 'evict-expired'
  for (const key of ['first', 'second', 'third']) {
    store.set(key, 'x'.repeat(1000), expiring ? { ttl: 1 } : {})
  }
  // Let the 1 ms TTLs run out.
  if (expiring) await wait(5)
  const keys = storage.keys()
  const before = { keys: keys.map(short), used: storage.used }
  const write = { key: 'report', size: scenario === 'evict-lru' ? 1500 : 2000 }
  const ok = store.set(write.key, 'y'.repeat(write.size))
  const left = storage.keys()
  return {
    before,
    write,
    ok,
    removed: keys.filter((k) => !left.includes(k)).map(short),
    after: { keys: left.map(short), used: storage.used },
    errors,
  }
}
