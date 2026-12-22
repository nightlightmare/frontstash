// The typed columns of the orders table, shared by the CSV and XLSX demos.
import type { Column } from 'frontstash/csv'
import type { Order } from './data'

/** For `downloadCSV`: the total is a number in the locale's notation, the date an ISO date. */
export const csvColumns: Column<Order>[] = [
  { key: 'id', header: 'ID' },
  { key: 'customer', header: 'Customer' },
  { key: 'total', header: 'Total', type: 'number' },
  { key: 'placed', header: 'Date', type: 'date' },
  { key: 'note', header: 'Note' },
]

/** For `downloadXLSX`: a number cell, a date cell and a date-and-time cell of the same moment. */
export const xlsxColumns: Column<Order>[] = [
  { key: 'id', header: 'ID' },
  { key: 'customer', header: 'Customer' },
  { key: 'total', header: 'Total', type: 'number' },
  { key: 'placed', header: 'Date', type: 'date' },
  { key: 'placed', header: 'Placed at (UTC)', type: 'datetime' },
  { key: 'note', header: 'Note' },
]
