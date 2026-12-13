import { getWindow } from '../shared/env'

const cache: Partial<Record<'local' | 'session', boolean>> = {}
const PROBE = '__frontstash_probe__'

/** The Web Storage of that kind, or `undefined` outside a browser. May throw (sandboxed iframe). */
export const webStorage = (kind: 'local' | 'session'): Storage | undefined =>
  getWindow()?.[`${kind}Storage`]

/**
 * Whether `localStorage`/`sessionStorage` really works, checked by a test write and removal
 * (old Safari private mode exposes the object but throws on `setItem`). Cached per kind.
 * Always `false` outside a browser.
 */
export function isStorageAvailable(kind: 'local' | 'session'): boolean {
  if (!getWindow()) return false
  return (cache[kind] ??= probe(kind))
}

function probe(kind: 'local' | 'session'): boolean {
  try {
    const s = webStorage(kind)!
    s.setItem(PROBE, PROBE)
    s.removeItem(PROBE)
    return true
  } catch {
    return false
  }
}
