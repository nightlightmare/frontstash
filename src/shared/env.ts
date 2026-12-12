// SSR safety: nothing in this file touches `window` or `document` at import time.
// Every helper reads the globals lazily, at call time.

/** `true` when running in a browser-like environment with a DOM. */
export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

/** The global `window`, or `undefined` outside a browser. */
export function getWindow(): Window | undefined {
  return isBrowser() ? window : undefined
}

/** The global `document`, or `undefined` outside a browser. */
export function getDocument(): Document | undefined {
  return typeof document !== 'undefined' ? document : undefined
}

// Declared locally so `src` does not depend on Node types; bundlers replace `process.env.NODE_ENV`.
declare const process: { env: Record<string, string | undefined> } | undefined

/** `console.warn` with a `[frontstash]` prefix, silenced when `NODE_ENV` is `production`. */
export function devWarn(message: string): void {
  if (typeof process === 'undefined' || process.env.NODE_ENV !== 'production') {
    console.warn(`[frontstash] ${message}`)
  }
}
