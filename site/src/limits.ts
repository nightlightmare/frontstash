// The Import page's limits (docs/design/promo.md Q15): parseCSV reads the whole input, so the demo
// refuses files that would make the tab unresponsive and shows only the first rows.

/** Files over 20 MB are refused. */
export const MAX_BYTES: number = 20 * 1024 * 1024

/** Rows shown in the result table. */
export const PREVIEW_ROWS: number = 100

/** A file size in megabytes with one decimal, for the "too large" message. */
export const megabytes = (bytes: number): string => (bytes / 1024 / 1024).toFixed(1)
