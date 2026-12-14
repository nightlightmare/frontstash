import { getDocument } from '../shared/env'
import type { StorageLike } from './types'

export interface CookieOptions {
  /**
   * A `Cookie` request header. Makes the storage a read-only snapshot of it, for the server:
   * `setItem` throws a `TypeError` (`set` returns `false` with `onError('unavailable')`).
   */
  cookie?: string
  /** Cookie lifetime in seconds. Defaults to 400 days, the longest Chrome keeps. Keep it ≥ your longest TTL. */
  maxAge?: number
  /** Defaults to `'/'`. */
  path?: string
  domain?: string
  /** Defaults to `'lax'`. */
  sameSite?: 'lax' | 'strict' | 'none'
  /** Defaults to `true` on `https:` pages. */
  secure?: boolean
}

/**
 * A `StorageLike` over cookies, for data the server needs during SSR:
 * `createStore({ namespace, backend: cookieStorage() })` in the browser, and
 * `cookieStorage({ cookie: request.headers.cookie })` on the server, which reads the same typed
 * values. Names and values are URI-encoded. A cookie the browser drops (over ~4 KB) throws a
 * `QuotaExceededError`, so the store's quota policy applies. Nothing is touched before the first call.
 */
export function cookieStorage(opts: CookieOptions = {}): StorageLike {
  const { cookie, maxAge = 34560000, path = '/', domain, sameSite = 'lax', secure } = opts
  // `undefined` for a snapshot: the header given, or nothing outside a browser.
  const doc = () => (cookie === undefined ? getDocument() : undefined)

  /** The cookies in document order; pairs without a name or with bad encoding are skipped. */
  const all = (): [string, string][] => {
    const out: [string, string][] = []
    for (const part of (cookie ?? doc()?.cookie ?? '').split(';')) {
      const i = part.indexOf('=')
      try {
        const name = decodeURIComponent(part.slice(0, i).trim())
        if (i > 0 && name) out.push([name, decodeURIComponent(part.slice(i + 1).trim())])
      } catch {
        // Not ours: a cookie that is not URI-encoded.
      }
    }
    return out
  }
  const get = (k: string): string | null => all().find((c) => c[0] === k)?.[1] ?? null

  const write = (k: string, v: string, age: number): void => {
    const d = doc()
    if (!d) throw new TypeError('[frontstash] read-only cookies')
    d.cookie =
      `${encodeURIComponent(k)}=${encodeURIComponent(v)};Max-Age=${age};Path=${path}` +
      `${domain ? `;Domain=${domain}` : ''};SameSite=${sameSite}` +
      `${(secure ?? d.location?.protocol === 'https:') ? ';Secure' : ''}`
  }

  return {
    getItem: get,
    setItem(k, v) {
      write(k, (v = String(v)), maxAge)
      // Browsers drop a cookie that is too large without an error.
      if (get(k) !== v) throw new DOMException(k, 'QuotaExceededError')
    },
    // A snapshot cannot delete the browser's cookies; expired entries still read as missing.
    removeItem: (k) => void (doc() && write(k, '', 0)),
    key: (i) => all()[i]?.[0] ?? null,
    get length() {
      return all().length
    },
  }
}
