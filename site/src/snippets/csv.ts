import { downloadCSV } from 'frontstash/download'

const orders = [
  { id: 1, customer: 'Иван Петров', total: 1234.5, note: 'Call first, "urgent"' },
  { id: 2, customer: 'Jürgen Müller', total: -20, note: '=HYPERLINK("https://example.com")' },
]

// UTF-8 with a BOM, `;` or `,` from the user's locale, formulas guarded.
downloadCSV(orders, 'orders.csv', {
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'customer', header: 'Customer' },
    { key: 'total', header: 'Total', type: 'number' },
    { key: 'note', header: 'Note' },
  ],
})
