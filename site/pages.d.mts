export interface PageEntry {
  lang: string
  id: string
  path: string
}
export declare const ORIGIN: string
export declare const BASE: string
export declare const CSP: string
export declare const pagePath: (lang: string, id: string) => string
export declare const pageUrl: (lang: string, id: string) => string
export declare const pageList: () => PageEntry[]
export declare function verificationTag(token: unknown): string
export declare const escape: (text: unknown) => string
export declare const inline: (text: string) => string
export declare const TO_XLSX_ENTRY: string
export declare const readPackage: () => unknown
export declare function sizeLimit(pkg: unknown, name: string): string
export declare function page(
  entry: PageEntry,
  options?: { verification?: string; dev?: boolean; pkg?: unknown },
): string
export declare function writePages(
  dir: string,
  options?: { verification?: string | undefined; dev?: boolean },
): Record<string, string>
export declare function sitemap(): string
