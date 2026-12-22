// The downloads demo's data (docs/design/promo.md Q17): a small orders table for the JSON, ZIP and
// clipboard panels, and a generator of made-up rows for the ~50 MB `saveStream` export.

export interface Order {
  id: number
  date: string
  customer: string
  city: string
  total: number
  note: string
}

/** Made-up orders with Cyrillic and German names, decimals, a negative total and a tricky note. */
export const ORDERS: Order[] = [
  {
    id: 1001,
    date: '2025-03-14',
    customer: 'Иван Петров',
    city: 'Москва',
    total: 1234.5,
    note: '',
  },
  {
    id: 1002,
    date: '2025-03-15',
    customer: 'Jürgen Müller',
    city: 'München',
    total: 89.9,
    note: 'Gift, "wrap it"',
  },
  {
    id: 1003,
    date: '2025-03-16',
    customer: 'Ada Lovelace',
    city: 'London',
    total: -15,
    note: 'Refund\nsecond line',
  },
]

/** Rows in the large export: about 100 bytes of CSV each, so 500 000 rows are ~50 MB. */
export const LARGE_ROWS = 500_000

export interface LargeRow {
  id: number
  date: string
  sku: string
  quantity: number
  price: string
  total: string
  comment: string
}

/** The `i`-th generated row (0-based): deterministic, ASCII only. */
export function largeRow(i: number): LargeRow {
  const quantity = (i % 9) + 1
  const cents = 100 + ((i * 7919) % 99_900)
  const day = String((i % 28) + 1).padStart(2, '0')
  const month = String((i % 12) + 1).padStart(2, '0')
  return {
    id: i + 1,
    date: `2025-${month}-${day}`,
    sku: `SKU-${String(i % 100_000).padStart(5, '0')}`,
    quantity,
    price: (cents / 100).toFixed(2),
    total: ((cents * quantity) / 100).toFixed(2),
    comment: `generated row ${i + 1} of the frontstash demo export`,
  }
}

/**
 * Yields `count` generated rows, handing control back to the event loop every `every` rows so the
 * page stays responsive and an abort button can be pressed mid-way.
 */
export async function* largeRows(
  count: number = LARGE_ROWS,
  every: number = 5000,
): AsyncGenerator<LargeRow> {
  for (let i = 0; i < count; i++) {
    // oxlint-disable-next-line no-await-in-loop -- yielding to the event loop is the point
    if (i && i % every === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    yield largeRow(i)
  }
}

/** A stream that UTF-8 encodes strings and reports the running byte count to `onBytes`. */
export function byteCounter(onBytes: (bytes: number) => void): TransformStream<string, Uint8Array> {
  const encoder = new TextEncoder()
  let bytes = 0
  return new TransformStream({
    transform(chunk, controller) {
      const data = encoder.encode(chunk)
      bytes += data.length
      onBytes(bytes)
      controller.enqueue(data)
    },
  })
}
