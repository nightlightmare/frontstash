// The HTML checks of the SSR smoke test for examples/ (docs/spec.md §6.5, ADR 15).
// The framework builds themselves run in CI (`ssr-examples` job).
import { describe, expect, it } from 'vitest'
import { MARKERS, decode, missingMarkers } from '../examples/smoke-ssr.mjs'

describe('SSR smoke checks', () => {
  it('decodes the entities React and Vue use, and drops comments', () => {
    expect(decode('&#x27;=1&#39;&quot;&amp;&lt;b&gt;&apos;<!-- -->x&#1048;')).toBe(`'=1'"&<b>'xИ`)
  })

  it('finds every marker in a page that rendered them', () => {
    const html = MARKERS.map((m) => m.replace("'", '&#x27;').replace(/<\/span>/, '<!-- --></span>'))
    expect(missingMarkers(`<main>${html.join('<br>')}</main>`)).toEqual([])
  })

  it('reports markers missing from an error page', () => {
    expect(missingMarkers('<h1>500 Internal Server Error</h1>')).toEqual(MARKERS)
  })
})
