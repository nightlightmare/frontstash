// The Import page's sample files (docs/design/promo.md Q15), generated in the browser so the
// repository holds no binary fixtures. Made-up data.
import { encodeCp1251 } from './cp1251'

export interface Sample {
  name: string
  bytes: Uint8Array
  mime: string
}

/** What 1C and Excel on a Russian Windows save: Windows-1251, `;`, decimal commas, CRLF. */
export const ONE_C_ROWS: string[][] = [
  ['№', 'Номенклатура', 'Количество', 'Цена', 'Сумма', 'Дата'],
  ['1', 'Ёлочная гирлянда "Звезда"', '2', '450,00', '900,00', '14.03.2025'],
  ['2', 'Чайник электрический', '1', '2 199,90', '2 199,90', '15.03.2025'],
  ['3', 'Бумага А4, 500 листов', '10', '389,50', '3 895,00', '17.03.2025'],
]

/** What Excel for Mac or Google Sheets save: UTF-8 with a BOM, `,`, decimal dots, CRLF. */
export const EXCEL_ROWS: string[][] = [
  ['Order', 'Customer', 'City', 'Total', 'Date'],
  ['1001', 'Иван Петров', 'Москва', '1234.50', '2025-03-14'],
  ['1002', 'Jürgen Müller', 'Köln', '-20.00', '2025-03-15'],
  ['1003', 'Ёлкина Анна', 'Санкт-Петербург, центр', '99.99', '2025-03-17'],
]

/** RFC 4180: quote a cell that holds the delimiter, a quote or a line break. */
const cell = (text: string, delimiter: string): string =>
  text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text

const join = (rows: string[][], delimiter: string): string =>
  rows.map((row) => row.map((c) => cell(c, delimiter)).join(delimiter)).join('\r\n') + '\r\n'

/** The 1C-style file. */
export function oneCSample(): Sample {
  return {
    name: 'sample-1c-windows-1251.csv',
    bytes: encodeCp1251(join(ONE_C_ROWS, ';')),
    mime: 'text/csv;charset=windows-1251',
  }
}

/** The Excel UTF-8 file, with a BOM. */
export function excelSample(): Sample {
  const body = new TextEncoder().encode(join(EXCEL_ROWS, ','))
  const bytes = new Uint8Array(body.length + 3)
  bytes.set([0xef, 0xbb, 0xbf])
  bytes.set(body, 3)
  return { name: 'sample-excel-utf8.csv', bytes, mime: 'text/csv;charset=utf-8' }
}
