import { describe, expect, expectTypeOf, it } from 'vitest'
import { toCSV } from '../../src/csv/csv'
import { toCSVStream } from '../../src/csv/stream'
import type { CsvOptions } from '../../src/csv/types'

async function read(stream: ReadableStream<string>): Promise<string[]> {
  const chunks: string[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

async function* failing() {
  yield { a: 1 }
  throw new Error('boom')
}

type Row = { id: number; name: unknown; price?: number }
const rows: Row[] = [
  { id: 1, name: 'plain', price: 1.5 },
  { id: 2, name: 'with, comma "and" quotes\r\nand lines' },
  { id: 3, name: '=cmd()', price: -2 },
  { id: 4, name: null },
]

async function* asyncRows<T>(items: T[]): AsyncGenerator<T> {
  for (const item of items) {
    // oxlint-disable-next-line no-await-in-loop -- deliberately yields to the event loop per row
    await Promise.resolve()
    yield item
  }
}

const variants: [string, CsvOptions<Row>][] = [
  ['defaults', { locale: 'en-US' }],
  ['ru-RU', { locale: 'ru-RU' }],
  ['no BOM, no header, \\n', { bom: false, header: false, eol: '\n' }],
  ['quote all, no guard', { quote: 'all', injectionGuard: false }],
  [
    'explicit columns',
    {
      columns: [
        { key: 'name', header: 'Name' },
        { header: 'Twice', value: (r) => r.id * 2, format: (v) => `x${String(v)}` },
      ],
    },
  ],
]

describe('toCSVStream', () => {
  it.each(variants)('is identical to toCSV (%s)', async (_, opts) => {
    expect((await read(toCSVStream(rows, opts))).join('')).toBe(toCSV(rows, opts))
  })

  it.each(variants)('is identical to toCSV for async iterables (%s)', async (_, opts) => {
    expect((await read(toCSVStream(asyncRows(rows), opts))).join('')).toBe(toCSV(rows, opts))
  })

  it('is identical to toCSV for empty input', async () => {
    expect((await read(toCSVStream([]))).join('')).toBe(toCSV([]))
    const opts: CsvOptions<Row> = { columns: [{ key: 'id', header: 'ID' }] }
    expect((await read(toCSVStream<Row>([], opts))).join('')).toBe(toCSV<Row>([], opts))
    expect(await read(toCSVStream([], { bom: false }))).toEqual([])
  })

  it('emits one chunk per row', async () => {
    expect(await read(toCSVStream(rows, { locale: 'en-US' }))).toHaveLength(rows.length)
  })

  it('pulls rows lazily', async () => {
    let produced = 0
    function* counting() {
      for (let i = 0; i < 1000; i++) {
        produced++
        yield { i }
      }
    }
    const reader = toCSVStream(counting()).getReader()
    await reader.read()
    expect(produced).toBeLessThan(10)
    await reader.cancel()
  })

  it('closes the source iterator when cancelled', async () => {
    let closed = false
    function* source() {
      try {
        for (;;) yield { a: 1 }
      } finally {
        closed = true
      }
    }
    const reader = toCSVStream(source()).getReader()
    await reader.read()
    await reader.cancel()
    expect(closed).toBe(true)
  })

  it('errors the stream when the source throws', async () => {
    await expect(read(toCSVStream(failing()))).rejects.toThrow('boom')
  })

  it('returns a ReadableStream of strings', () => {
    expectTypeOf(toCSVStream(rows)).toEqualTypeOf<ReadableStream<string>>()
  })
})
