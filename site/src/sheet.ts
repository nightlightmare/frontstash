// The sheet name `toXLSX` writes for a `sheetName` option (docs/spec.md §4.4), shown live on the
// XLSX page. The library does not export it; test/site/xlsx.test.ts checks this copy against the
// name in a generated workbook.

/** Characters XML 1.0 forbids, which the writer drops. */
const FORBIDDEN = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

/** Forbidden characters dropped, cut to 31 characters, `[]:*?/\` and an edge `'` → `_`. */
export const sheetName = (name: string): string =>
  name
    .replace(FORBIDDEN, '')
    .slice(0, 31)
    .replace(/[[\]:*?/\\]|^'|'$/g, '_') || 'Sheet1'
