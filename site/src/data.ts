// The orders table every export demo uses (docs/design/promo.md Q9): Cyrillic and German names,
// decimal totals, a negative number, dates, a note with a comma, a quote and a line break, and a
// harmless formula that Excel would run. Made up; dates are UTC, and the demos export them in UTC
// so the files are the same everywhere.

export interface Order {
  id: number
  customer: string
  total: number
  placed: Date
  note: string
}

export const orders: Order[] = [
  {
    id: 1001,
    customer: 'Иван Петров',
    total: 1234.5,
    placed: new Date(Date.UTC(2025, 2, 14, 9, 30)),
    note: 'Call first, "urgent"\nback door',
  },
  {
    id: 1002,
    customer: 'Jürgen Müller',
    total: -20,
    placed: new Date(Date.UTC(2025, 2, 15, 16, 5)),
    note: '=HYPERLINK("https://example.com","Click me")',
  },
  {
    id: 1003,
    customer: 'Ёлкина Анна',
    total: 99.99,
    placed: new Date(Date.UTC(2025, 2, 17, 11, 45)),
    note: 'Gift wrap',
  },
]

/** The column headers of the table, in English: the demos export the same header in every language. */
export const HEADERS: string[] = ['ID', 'Customer', 'Total', 'Date', 'Note']

/** `YYYY-MM-DD` of a UTC date. */
export const isoDate = (date: Date): string => date.toISOString().slice(0, 10)

/** The table as text cells, header first: what a hand-written export would join. */
export function orderTable(): string[][] {
  return [
    HEADERS,
    ...orders.map((o) => [String(o.id), o.customer, String(o.total), isoDate(o.placed), o.note]),
  ]
}
