// Small DOM helpers for the interactive demos. The page's static HTML (site/pages.mjs) has an
// empty `#demo` section; a page script fills it with panels built here, in the page's language.
/// <reference types="vite/client" />
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the stylesheet
import './panel.css'

export type Lang = 'en' | 'ru'

/** The page's language, from `<html lang>`. */
export const pageLang = (): Lang => (document.documentElement.lang === 'ru' ? 'ru' : 'en')

type Child = Node | string | false | null | undefined
type Attrs = Record<string, string | boolean | undefined>

/** Creates an element with attributes (`true` sets an empty one) and children. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    if (value === true) el.setAttribute(name, '')
    else if (typeof value === 'string') el.setAttribute(name, value)
  }
  for (const child of children) if (child) el.append(child)
  return el
}

/** Text with `backtick` spans as inline code, like `inline` in site/pages.mjs. */
export function rich(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment()
  for (const [i, part] of text.split('`').entries()) {
    if (part) fragment.append(i % 2 ? h('code', {}, part) : part)
  }
  return fragment
}

/** Replaces the children of `el` with `text`, rendered by `rich`. */
export function setRich(el: Element, text: string): void {
  el.replaceChildren(rich(text))
}

/** A `<section>` with an `<h3>` heading that labels it. */
export function panel(id: string, title: string, ...children: Child[]): HTMLElement {
  return h(
    'section',
    { class: 'panel', id, 'aria-labelledby': `${id}-heading` },
    h('h3', { id: `${id}-heading` }, title),
    ...children,
  )
}

/** A paragraph of `rich` text. */
export const p = (text: string, attrs: Attrs = {}): HTMLParagraphElement =>
  h('p', attrs, rich(text))

/** A button that runs `onClick`. */
export function button(id: string, label: string, onClick: () => unknown): HTMLButtonElement {
  const el = h('button', { id, type: 'button' }, label)
  el.addEventListener('click', () => void onClick())
  return el
}

/** Puts `nodes` into the page's `#demo` section in place of its "coming soon" note. */
export function mount(...nodes: Node[]): void {
  const demo = document.querySelector('#demo')
  demo?.querySelector(':scope > .note')?.remove()
  demo?.append(...nodes)
}

/** Formats an integer with the page language's digit grouping. */
export const int = (n: number): string => new Intl.NumberFormat(pageLang()).format(n)
