<script setup lang="ts">
// Runs during SSR with no window, document or localStorage.
import { toCSV } from 'frontstash/csv'
import { downloadCSV } from 'frontstash/download'
import { createStore } from 'frontstash/storage'

const rows = [{ name: 'Иван', total: 1.5, formula: '=SUM(A1:A2)' }]

// No localStorage on the server: the store falls back to memory.
const store = createStore<{ answer: number }>({ namespace: 'example' })
store.set('answer', 42)
// useState carries the server values to the client, so hydration matches.
const backend = useState('backend', () => store.backend)
const stored = useState('stored', () => store.get('answer'))
// Server-side downloads are no-ops (with a dev warning outside production).
if (import.meta.server) downloadCSV(rows, 'rows.csv')
const csv = toCSV(rows, { locale: 'ru-RU' })
</script>

<template>
  <main>
    <h1>frontstash + Nuxt</h1>
    <p>
      Store backend on the server: <span data-testid="backend">{{ backend }}</span
      >, stored value:
      <span data-testid="stored">{{ stored }}</span>
    </p>
    <p>downloadCSV on the server: <span data-testid="download">noop</span></p>
    <pre data-testid="csv">{{ csv }}</pre>
    <Theme />
  </main>
</template>
