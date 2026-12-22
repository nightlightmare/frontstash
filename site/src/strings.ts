// Reads the strings a page's demo section left for its script (`jsonBlock` in site/html.mjs).

/** The JSON block `#id` of the page, parsed; `{}` when it is missing. */
export function readStrings<T>(id: string): T {
  return JSON.parse(document.getElementById(id)?.textContent || '{}') as T
}

/** Replaces `{name}` placeholders with `values[name]`. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match))
