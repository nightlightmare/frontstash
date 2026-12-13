# 🗄️ frontstash

[![npm](https://img.shields.io/npm/v/frontstash)](https://www.npmjs.com/package/frontstash)
[![bundle size](https://img.shields.io/bundlephobia/minzip/frontstash)](https://bundlephobia.com/package/frontstash)
[![CI](https://github.com/nightlightmare/frontstash/actions/workflows/ci.yml/badge.svg)](https://github.com/nightlightmare/frontstash/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/frontstash)](./LICENSE)
![zero deps](https://img.shields.io/badge/dependencies-0-brightgreen)

**Store it, export it, download it.** CSV that opens correctly in Excel in any locale, and one-line file downloads that clean up after themselves. Zero dependencies, SSR-safe, tree-shakable.

```sh
npm i frontstash
```

> **v0.1 ships `frontstash/csv` and `frontstash/download`.** Typed storage with TTL and migrations (`frontstash/storage`) is planned for v0.2–v0.3.

## CSV that Excel actually understands

```ts
import { downloadCSV } from 'frontstash'

downloadCSV(orders, 'orders.csv', {
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'customer', header: 'Customer' },
    { header: 'Total', value: (o) => o.total },
  ],
})
```

- UTF-8 BOM, so non-Latin text isn't garbled
- Picks `;` or `,` automatically based on the user's locale, like Excel does, and writes numbers with the matching decimal separator
- RFC 4180 quoting for delimiters, quotes, line breaks and leading/trailing spaces
- **CSV injection protection** on by default: text cells starting with `=`, `+`, `-`, `@`, tab or CR get a `'` prefix; numbers are left alone, so negatives stay numbers
- Streaming mode for large exports: `toCSVStream(rows)`

**`frontstash/csv` also works in Node** (and Bun, Deno): generate CSV on the server with the same Excel-friendly defaults.

## Downloads in one line

```ts
import { downloadFile, downloadJSON } from 'frontstash/download'

downloadJSON(state, 'backup.json')
downloadFile(blob, 'report.pdf')
```

Object URLs are revoked at the right moment (not too early for Safari, never leaked), the temporary link is attached to the DOM so Firefox downloads too, and file names are sanitized. On the server every `download*` is a no-op with a dev warning.

## API

| Import                | Functions                                                                        |
| --------------------- | -------------------------------------------------------------------------------- |
| `frontstash/csv`      | `toCSV`, `toCSVStream`, `escapeCsvCell`                                          |
| `frontstash/download` | `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL`, `sanitizeFilename` |
| `frontstash`          | everything above, plus `StashError`                                              |

### `frontstash/csv`

```ts
toCSV<R extends object>(rows: Iterable<R>, opts?: CsvOptions<R>): string
toCSVStream<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: CsvOptions<R>): ReadableStream<string>
escapeCsvCell(value: unknown, opts?: { delimiter?; injectionGuard?; quote? }): string
```

`toCSVStream` emits one chunk per row and its output is identical to `toCSV`. Pipe it through `TextEncoderStream` to get bytes.

| Option             | Default                        | Meaning                                                           |
| ------------------ | ------------------------------ | ----------------------------------------------------------------- |
| `columns`          | keys of the first row          | `{ key?, header, value?(row), format?(v) }[]`, in output order    |
| `delimiter`        | `'auto'`                       | `','`, `';'`, `'\t'`, or `'auto'` (`;` for decimal-comma locales) |
| `decimalSeparator` | `'auto'`                       | separator for `number` cells; `'auto'` follows `locale`           |
| `locale`           | `navigator.language` or `'en'` | used by the `'auto'` options                                      |
| `eol`              | `'\r\n'`                       | or `'\n'`; no trailing line break                                 |
| `bom`              | `true`                         | prepend the UTF-8 BOM                                             |
| `header`           | `true`                         | write the header line                                             |
| `quote`            | `'auto'`                       | `'all'` quotes every cell                                         |
| `injectionGuard`   | `true`                         | `'` prefix for text starting with `=`, `+`, `-`, `@`, tab, CR     |

Cells: `null`/`undefined` → empty, `Date` → ISO 8601, objects → JSON. The output of `format` is text and is guarded like any other string.

### `frontstash/download`

```ts
downloadFile(data: string | Blob | ArrayBuffer | Uint8Array, filename: string, opts?: { mime?: string }): void
downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void // space defaults to 2
downloadCSV<R extends object>(rows: Iterable<R>, filename: string, opts?: CsvOptions<R>): void
downloadURL(url: string, filename?: string): void // same-origin, data: and blob: URLs
sanitizeFilename(name: string, opts?: { replacement?: string; maxLength?: number }): string
```

`sanitizeFilename` replaces characters Windows forbids (`<>:"/\|?*` and control characters, with `_` by default), escapes reserved device names (`CON`, `NUL`, `COM1`…), drops trailing dots and spaces, normalizes unicode to NFC and limits the length to 255 while keeping the extension. It returns `'download'` if nothing usable is left.

## Size

| Import                                        | min+gzip |
| --------------------------------------------- | -------- |
| `frontstash/csv`                              | < 1.2 kB |
| `frontstash/download` (without `downloadCSV`) | < 0.6 kB |

## License

MIT © nightlightmare
