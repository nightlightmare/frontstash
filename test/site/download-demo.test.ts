// The downloads demo's helpers (site/src/download/data.ts).
import { describe, expect, it } from 'vitest'
import { byteCounter, LARGE_ROWS, largeRow, largeRows, ORDERS } from '../../site/src/download/data'
import { toCSV, toCSVStream } from '../../src/csv'

describe('ORDERS', () => {
  it('has Cyrillic, umlauts, a negative total and a multi-line note', () => {
    const csv = toCSV(ORDERS)
    expect(csv).toContain('Иван Петров')
    expect(csv).toContain('Jürgen Müller')
    expect(ORDERS.some((o) => o.total < 0)).toBe(true)
    expect(csv).toContain('"Refund\nsecond line"')
  })
})

describe('largeRows', () => {
  it('yields deterministic rows', async () => {
    const rows: unknown[] = []
    for await (const row of largeRows(3, 2)) rows.push(row)
    expect(rows).toEqual([largeRow(0), largeRow(1), largeRow(2)])
    expect(largeRow(0)).toEqual(largeRow(0))
    expect(largeRow(0).id).toBe(1)
  })

  it('makes a CSV of about 50 MB', () => {
    const sample = 1000
    const bytes = new TextEncoder().encode(
      toCSV(Array.from({ length: sample }, (_, i) => largeRow(i * 499))),
    ).length
    const total = (bytes / sample) * LARGE_ROWS
    expect(total).toBeGreaterThan(45e6)
    expect(total).toBeLessThan(60e6)
  })
})

describe('byteCounter', () => {
  it('encodes UTF-8 and counts the bytes', async () => {
    const counts: number[] = []
    const chunks: Uint8Array[] = []
    await toCSVStream([{ a: 'я' }, { a: 'b' }], { bom: false })
      .pipeThrough(byteCounter((n) => counts.push(n)))
      .pipeTo(new WritableStream({ write: (c) => void chunks.push(c) }))
    const text = new TextDecoder().decode(Buffer.concat(chunks))
    expect(text).toBe(toCSV([{ a: 'я' }, { a: 'b' }], { bom: false }))
    expect(counts.at(-1)).toBe(Buffer.concat(chunks).length)
  })
})
