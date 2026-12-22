import type { DemoContext, DemoHtml } from './csv.mjs'
export declare const STRINGS: Record<string, Record<string, unknown>>
export declare function xlsxDemo(
  lang: string,
  ctx: DemoContext & { sizes: { toXLSX: string } },
): DemoHtml
