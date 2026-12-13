import type { StorageLike } from './types'

/** An in-memory `StorageLike`: what a store uses for `'memory'` and as its fallback. */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>()

  get length(): number {
    return this.m.size
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v))
  }
  removeItem(k: string): void {
    this.m.delete(k)
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null
  }
}
