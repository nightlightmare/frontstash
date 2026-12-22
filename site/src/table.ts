// DOM helpers for the demos' accessible tables (docs/design/promo.md Q40: captions, `<th scope>`,
// differences stated in text).

/** A new element with attributes and text or child nodes. */
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (string | Node)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value)
  el.append(...children)
  return el
}

export interface Cell {
  text: string
  /** A remark shown after the text, e.g. "runs as a formula". */
  note?: string | undefined
}

/**
 * A table with a caption and column headers. With `rowLabel`, each row starts with its number as a
 * row header, as in a spreadsheet.
 */
export function cellTable(
  caption: string,
  headers: string[],
  rows: Cell[][],
  rowLabel?: string,
): HTMLTableElement {
  const head = element('tr')
  if (rowLabel) head.append(element('th', { scope: 'col' }, rowLabel))
  for (const h of headers) head.append(element('th', { scope: 'col' }, h))
  const body = element('tbody')
  rows.forEach((row, i) => {
    const tr = element('tr')
    if (rowLabel) tr.append(element('th', { scope: 'row' }, String(i + 1)))
    for (const cell of row) {
      const td = element('td', {}, cell.text)
      if (cell.note) td.append(' ', element('strong', { class: 'flag' }, `(${cell.note})`))
      tr.append(td)
    }
    body.append(tr)
  })
  return element('table', {}, element('caption', {}, caption), element('thead', {}, head), body)
}
