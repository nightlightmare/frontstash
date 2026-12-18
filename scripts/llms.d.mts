export declare const REPO: string
export declare const SITE: string
export interface Heading {
  level: number
  text: string
  line: number
  anchor: string
}
export declare function githubAnchor(heading: string): string
export declare function parseHeadings(markdown: string): Heading[]
export declare function firstSentence(lines: string[], start: number): string
export declare function absoluteLinks(markdown: string): string
export declare function buildFull(readme: string): string
export declare function buildIndex(readme: string): string
export declare function run(root: URL, check: boolean): string[]
