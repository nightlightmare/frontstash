import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createStore } from '../../src/storage/store'

describe('storage properties', () => {
  it('set → get returns every JSON value unchanged', () => {
    const store = createStore<Record<string, unknown>>({
      namespace: 'p',
      backend: 'memory',
      serialize: JSON.stringify,
      deserialize: JSON.parse,
    })
    fc.assert(
      fc.property(fc.string(), fc.jsonValue(), (key, value) => {
        expect(store.set(key, value)).toBe(true)
        expect(store.get(key)).toEqual(JSON.parse(JSON.stringify(value)))
        expect(store.keys()).toContain(key)
      }),
    )
  })

  it('set → get keeps every value the default serializer supports', () => {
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
        fc.string().map((s) => `\0${s}`),
        fc.double({ noNaN: true, noDefaultInfinity: true }).filter((n) => !Object.is(n, -0)),
        fc.boolean(),
        fc.constant(null),
        fc.constant(undefined),
        fc.bigInt(),
        fc.date(),
      ),
    }))
    const store = createStore<Record<string, unknown>>({ namespace: 'p', backend: 'memory' })
    fc.assert(
      fc.property(fc.string(), tree, (key, value) => {
        store.set(key, value)
        expect(store.get(key)).toStrictEqual(value)
      }),
    )
  })

  it('clear() never touches keys outside the namespace', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string(), { maxLength: 10 }),
        fc.array(fc.string()),
        (foreign, own) => {
          const backend = new Map<string, string>()
          const storage = {
            getItem: (k: string) => backend.get(k) ?? null,
            setItem: (k: string, v: string) => void backend.set(k, v),
            removeItem: (k: string) => void backend.delete(k),
            key: (i: number) => [...backend.keys()][i] ?? null,
            get length() {
              return backend.size
            },
          }
          const outside = foreign.filter((k) => !k.startsWith('ns:'))
          for (const k of outside) backend.set(k, k)
          const store = createStore<Record<string, string>>({ namespace: 'ns', backend: storage })
          for (const k of own) store.set(k, k)
          store.clear()
          expect([...backend.keys()]).toEqual(outside)
        },
      ),
    )
  })
})
