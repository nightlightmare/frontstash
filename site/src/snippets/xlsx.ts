import { downloadXLSX } from 'frontstash/xlsx'

const orders = [
  { id: 1, sku: '007', amount: '1234.50', createdAt: new Date(), dueDate: '2025-01-31' },
  { id: 2, sku: '1234567890123456', amount: '-20', createdAt: new Date(), dueDate: '2025-02-28' },
]

// A real workbook: text stays text, numbers and dates are typed cells.
await downloadXLSX(orders, 'orders.xlsx', {
  sheetName: 'Orders',
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'sku', header: 'SKU' },
    { key: 'amount', header: 'Amount', type: 'number' },
    { key: 'createdAt', header: 'Created', type: 'datetime' },
    { key: 'dueDate', header: 'Due', type: 'date' },
  ],
})
