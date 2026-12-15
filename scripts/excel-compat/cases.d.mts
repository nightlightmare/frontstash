import type { Column } from '../../src/csv'

export interface CompatCase {
  name: string
  locale: string
  delimiter: ',' | ';'
  language: number
}
export interface CompatRow {
  id: number
  name: string
  total: number
  formula: string
  note: string
  date: Date | string
  datetime: Date | number
}
export declare const CASES: CompatCase[]
export declare const timeZone: string
export declare const rows: CompatRow[]
export declare const columns: Column<CompatRow>[]
export declare const filterOptions: (c: CompatCase) => string
export declare const checkWorkbook: (data: Uint8Array) => string[]
export declare const sheetName: string
export declare const xlsxExportOptions: string
export declare const xlsxImportOptions: string
export declare const checkXlsxCsv: (csv: string) => string[]
