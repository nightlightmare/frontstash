// A server component: frontstash runs during SSR with no window, document or localStorage.
import { toCSV } from 'frontstash/csv'
import { downloadCSV } from 'frontstash/download'
import { createStore } from 'frontstash/storage'
import { Theme } from './theme'

const rows = [{ name: 'Иван', total: 1.5, formula: '=SUM(A1:A2)' }]

// Render on every request, so the smoke test exercises SSR rather than a prerendered page.
export const dynamic = 'force-dynamic'

export default function Page() {
  // No localStorage on the server: the store falls back to memory.
  const store = createStore<{ answer: number }>({ namespace: 'example' })
  store.set('answer', 42)
  // Server-side downloads are no-ops (with a dev warning outside production).
  downloadCSV(rows, 'rows.csv')

  return (
    <main>
      <h1>frontstash + Next.js (app router)</h1>
      <p>
        Store backend on the server: <span data-testid="backend">{store.backend}</span>, stored
        value: <span data-testid="stored">{store.get('answer')}</span>
      </p>
      <p>
        downloadCSV on the server: <span data-testid="download">noop</span>
      </p>
      <pre data-testid="csv">{toCSV(rows, { locale: 'ru-RU' })}</pre>
      <Theme />
    </main>
  )
}
