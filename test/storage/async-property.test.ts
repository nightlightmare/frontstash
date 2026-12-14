// Property: any structured-clonable value survives set → get in the async store (docs/spec.md §6.2).
import * as fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { createAsyncStore as Create } from '../../src/storage/async-store'
import { fakeIndexedDB, freshCreateAsyncStore } from './idb-env'

let createAsyncStore: typeof Create
beforeAll(async () => {
  fakeIndexedDB()
  createAsyncStore = await freshCreateAsyncStore()
})
afterAll(() => vi.unstubAllGlobals())

const { tree } = fc.letrec((tie) => ({
  tree: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    tie('leaf'),
    fc.array(tie('tree')),
    fc.dictionary(fc.string(), tie('tree'), { noNullPrototype: true }),
    fc.array(fc.tuple(tie('tree'), tie('tree'))).map((e) => new Map(e)),
    fc.array(tie('tree')).map((v) => new Set(v)),
  ),
  leaf: fc.oneof(
    fc.string(),
    fc.double(),
    fc.boolean(),
    fc.constant(null),
    fc.constant(undefined),
    fc.bigInt(),
    fc.date(),
    fc.uint8Array(),
    fc.float64Array(),
    fc.uint8Array().map((b) => b.buffer),
  ),
}))

describe('async storage properties', () => {
  it.each(['indexeddb', 'memory'] as const)(
    '%s: set → get keeps every structured-clonable value',
    async (backend) => {
      const store = createAsyncStore<Record<string, unknown>>({ namespace: 'p', backend })
      await fc.assert(
        fc.asyncProperty(fc.string(), tree, async (key, value) => {
          const stored = await store.set(key, value)
          if (value === undefined) {
            expect(await store.has(key)).toBe(false)
            return
          }
          expect(stored).toBe(true)
          expect(await store.get(key)).toStrictEqual(value)
          expect(await store.keys()).toEqual([key])
          await store.clear()
        }),
        { numRuns: 60 },
      )
    },
    30_000,
  )
})
