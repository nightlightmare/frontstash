export interface DemoContext {
  repo: string
  href: (page: string) => string
}
export interface DemoHtml {
  demo: string
  after?: string
}
export declare const OWASP: string
export declare const STRINGS: Record<string, Record<string, unknown>>
export declare function csvDemo(lang: string, ctx: DemoContext): DemoHtml
