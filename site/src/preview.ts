// "What Excel will roughly show" on the CSV page (docs/design/promo.md Q11): reads a CSV file the
// way Excel does when it is double-clicked, with parseCSV and an explicit encoding and delimiter.
// An approximation: the real check is the LibreOffice job of ADR 14.
import { parseCSV, type ParseDelimiter } from 'frontstash/csv'

/** The locales of the CSV page's select. */
export const LOCALES: string[] = ['en-US', 'de-DE', 'ru-RU']

/** The select's default for a page language: `ru` → `ru-RU`, anything else → `en-US`. */
export const defaultLocale = (lang: string): string => (lang === 'ru' ? 'ru-RU' : 'en-US')

export interface ExcelReading {
  /** `utf-8` with a BOM, else the ANSI code page of the locale's Windows. */
  encoding: string
  /** The Windows list separator: `;` where the decimal separator is a comma, `,` otherwise. */
  delimiter: ParseDelimiter
}

const hasBom = (bytes: Uint8Array): boolean =>
  bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf

/** How Excel on Windows in `locale` reads a double-clicked CSV file with these bytes. */
export function excelReading(bytes: Uint8Array, locale: string): ExcelReading {
  const decimalComma =
    new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ===
    ','
  return {
    encoding: hasBom(bytes) ? 'utf-8' : locale.startsWith('ru') ? 'windows-1251' : 'windows-1252',
    delimiter: decimalComma ? ';' : ',',
  }
}

export interface PreviewCell {
  text: string
  /** Excel would evaluate the cell instead of showing its text. */
  formula: boolean
}

export interface Preview extends ExcelReading {
  rows: PreviewCell[][]
}

/**
 * Text Excel evaluates: starting with `=` or `@`, or `+`/`-` when it is not a number in either
 * decimal notation (`-20` stays a number).
 */
export const isFormula = (text: string): boolean =>
  /^[=@]/.test(text) || (/^[+-]/.test(text) && !/^[+-]\d+(?:[.,]\d+)?$/.test(text))

/** The grid Excel would roughly show for `bytes` in `locale`. */
export function excelPreview(bytes: Uint8Array, locale: string): Preview {
  const reading = excelReading(bytes, locale)
  const { rows } = parseCSV(bytes, { header: false, ...reading })
  return {
    ...reading,
    rows: rows.map((row) => row.map((text) => ({ text, formula: isFormula(text) }))),
  }
}

export interface PreviewSummary {
  rows: number
  columns: number
  /** The grid has the table's shape: one record per row, one cell per column. */
  shapeOk: boolean
  /** Every customer name reads as written (no mojibake). */
  textOk: boolean
  /** Cells Excel would run as formulas. */
  formulas: number
}

/** Compares a preview with the table it was exported from, for the text under each grid. */
export function summarize(preview: Preview, table: string[][]): PreviewSummary {
  const columns = Math.max(0, ...preview.rows.map((r) => r.length))
  const cells = new Set(preview.rows.flat().map((c) => c.text))
  return {
    rows: preview.rows.length,
    columns,
    shapeOk:
      preview.rows.length === table.length &&
      preview.rows.every((r) => r.length === table[0]!.length),
    textOk: table.slice(1).every((row) => cells.has(row[1]!)),
    formulas: preview.rows.flat().filter((c) => c.formula).length,
  }
}
