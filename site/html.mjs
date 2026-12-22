// HTML helpers shared by pages.mjs and the demo sections in site/demos/.

export const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

/** Escapes text and renders `backtick` spans as inline code. */
export const inline = (text) =>
  escape(text).replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`)

/** `inline`, plus `[text](url)` links. */
export const rich = (text) =>
  inline(text).replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_, label, url) => `<a href="${url}">${label}</a>`,
  )

/**
 * Strings for a page script, as a JSON block it reads with `readStrings` (site/src/strings.ts).
 * Not executed, so the CSP's `script-src 'self'` does not apply; `<` is escaped so the text cannot
 * close the element.
 */
export const jsonBlock = (id, value) =>
  `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`
