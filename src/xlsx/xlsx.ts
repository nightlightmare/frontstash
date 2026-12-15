import { wallTime, type WallTime } from '../csv/dates'
import type { Column } from '../csv/types'
import { downloadFile } from '../download/download'
import { devWarn } from '../shared/env'
import { writeZip } from '../shared/zip'

export interface XlsxOptions<R> {
  /** The CSV `Column`, including `type`. Defaults to the keys of the first row. */
  columns?: Column<R>[]
  /** Default `true`: write a header row. */
  header?: boolean
  /** Default `'Sheet1'`; `[]:*?/\` and edge `'` are replaced with `_`, cut to 31 characters. */
  sheetName?: string
  /** IANA time zone for the wall time of dates; defaults to the runtime's. */
  timeZone?: string
  /** Deflate the parts when `CompressionStream` is available. Default `true`. */
  compress?: boolean
  /** Aborting rejects with `signal.reason`; an aborted signal rejects before any work. */
  signal?: AbortSignal
}

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const NS = 'http://schemas.openxmlformats.org/'
const REL = NS + 'officeDocument/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = ` xmlns="${NS}spreadsheetml/2006/main"`
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'

/** A relationships part: `[id, type, target]` triples. */
const rels = (...list: string[][]): string =>
  `<Relationships xmlns="${NS}package/2006/relationships">${list
    .map(
      ([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`,
    )
    .join('')}</Relationships>`

/** Drops the characters XML 1.0 forbids (controls, lone surrogates, U+FFFE, U+FFFF). */
const clean = (s: string): string =>
  s.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')

/** Escapes markup characters and CR (which XML would turn into LF) as character references. */
const xml = (s: string): string => s.replace(/[&<>"\r]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Excel's limits: more is a `RangeError`, since silently cutting data is worse than failing. */
const limit = (n: number, max: number, what: string): void => {
  if (n > max) throw new RangeError(`frontstash: XLSX over ${max} ${what}`)
}

/** Column letters of a zero-based index: 0 → `A`, 26 → `AA`. */
const letters = (i: number): string =>
  (i > 25 ? letters(((i / 26) | 0) - 1) : '') + String.fromCharCode(65 + (i % 26))

/**
 * Builds an XLSX workbook (one sheet) from `rows`: strings inline (never formulas), numbers,
 * booleans, and dates as serial numbers shown in the reader's locale. Accepts sync and async
 * iterables. More than 1 048 576 rows (header included), 16 384 columns or 32 767 characters in a
 * cell → `RangeError`. Works in any runtime.
 */
export async function toXLSX<R extends object>(
  rows: Iterable<R> | AsyncIterable<R>,
  opts: XlsxOptions<R> = {},
): Promise<Blob> {
  const { signal } = opts
  signal?.throwIfAborted()
  let columns = opts.columns
  let wall: ((value: unknown) => WallTime | undefined) | undefined
  let r = 0
  const out: string[] = []

  /** One cell of row `r` in column `i`; `''` when the value leaves the cell empty. */
  const cell = (v: unknown, i: number, c?: Column<R>): string => {
    const type = c?.format ? ((v = c.format(v)), 0) : c?.type
    let s = 0
    if (type == 'number' && typeof v == 'string' && v.trim() && isFinite(+v)) v = +v
    else if (type ? type != 'number' : v instanceof Date) {
      const p = (wall ??= wallTime(opts.timeZone))(v)
      if (!p) return ''
      const date = type == 'date'
      v = `${p.year}-${p.month}-${p.day}` + (date ? '' : `T${p.hour}:${p.minute}:${p.second}Z`)
      // Excel shows 1900-01-01 to 9999-12-31; other dates stay readable as text.
      if (+p.year! < 1900 || +p.year! > 9999) v = (v as string).replace(/T(.*)Z/, ' $1')
      else {
        // Days since 1899-12-30, plus the 29 February 1900 that Excel counts but never was.
        const n = Date.parse(v as string) / 864e5 + 25569
        ;[v, s] = [n < 61 ? n - 1 : n, date ? 1 : 2]
      }
    }
    const ref = ` r="${letters(i)}${r}"`
    if (typeof v == 'bigint' && Number.isSafeInteger(Number(v))) v = Number(v)
    if (typeof v == 'number')
      return isFinite(v) ? `<c${ref}${s ? ` s="${s}"` : ''}><v>${v}</v></c>` : ''
    if (typeof v == 'boolean') return `<c${ref} t="b"><v>${+v}</v></c>`
    if (v == null) return ''
    const t = clean(typeof v == 'object' ? JSON.stringify(v) : String(v))
    limit(t.length, 32767, 'characters in a cell')
    return t
      ? `<c${ref} t="inlineStr"><is><t${/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : ''}>${xml(
          // A literal `_xHHHH_` would be read as an escaped character: escape its `_`.
          t.replace(/_(?=x[\dA-Fa-f]{4}_)/g, '_x005F_'),
        )}</t></is></c>`
      : ''
  }

  const row = (values: unknown[], cols?: Column<R>[]): void => {
    limit(++r, 1048576, 'rows')
    const cells = values.map((v, i) => cell(v, i, cols?.[i])).join('')
    if (cells) out.push(`<row r="${r}">${cells}</row>`)
  }

  const start = (cols: Column<R>[]): Column<R>[] => {
    limit(cols.length, 16384, 'columns')
    if (opts.header !== false) row(cols.map((c) => c.header))
    return cols
  }

  if (columns) start(columns)
  for await (const item of rows) {
    const cols = (columns ??= start(
      Object.keys(item).map((key): Column<R> => ({ key: key as keyof R, header: key })),
    ))
    row(
      cols.map((c) => (c.value ? c.value(item) : c.key === undefined ? undefined : item[c.key])),
      cols,
    )
    if (r % 1000 == 0) signal?.throwIfAborted()
  }

  const name =
    xml(
      clean(opts.sheetName ?? '')
        .slice(0, 31)
        .replace(/[[\]:*?/\\]|^'|'$/g, '_'),
    ) || 'Sheet1'
  const time = Date.now()
  const zip = await writeZip(
    [
      [
        '[Content_Types].xml',
        `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}worksheet+xml"/></Types>`,
      ],
      ['_rels/.rels', rels(['rId1', 'officeDocument', 'xl/workbook.xml'])],
      [
        'xl/workbook.xml',
        `<workbook${MAIN} xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ],
      [
        'xl/_rels/workbook.xml.rels',
        rels(['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'styles', 'styles.xml']),
      ],
      [
        'xl/styles.xml',
        `<styleSheet${MAIN}><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="22" applyNumberFormat="1"/></cellXfs></styleSheet>`,
      ],
      [
        'xl/worksheets/sheet1.xml',
        new Blob([HEAD, `<worksheet${MAIN}><sheetData>`, ...out, '</sheetData></worksheet>']),
      ],
    ].map(([path, data]) => ({
      name: path as string,
      data: typeof data == 'string' ? HEAD + data : data!,
      time,
    })),
    opts.compress ?? true,
    signal,
  )
  return new Blob([zip], { type: MIME })
}

/**
 * Saves `toXLSX(rows, opts)` as `filename` through `downloadFile`. An abort rejects with
 * `signal.reason` and no download starts. A no-op (with a dev warning) on the server.
 */
export async function downloadXLSX<R extends object>(
  rows: Iterable<R> | AsyncIterable<R>,
  filename: string,
  opts?: XlsxOptions<R>,
): Promise<void> {
  if (typeof document === 'undefined') return devWarn('download skipped: no DOM')
  downloadFile(await toXLSX(rows, opts), filename)
}
