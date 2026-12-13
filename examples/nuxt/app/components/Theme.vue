<script setup lang="ts">
// Rendered on the server too: frontstash must not touch browser globals at import time or when
// a store is created.
import { downloadCSV } from 'frontstash/download'
import { createStore } from 'frontstash/storage'

type Schema = { theme: 'light' | 'dark' }
const store = createStore<Schema>({ namespace: 'example' })

// The server and the first client render use the default, so hydration always matches; the
// stored theme is read after mount and kept in sync, also across tabs.
const theme = ref<Schema['theme']>('light')
let off: (() => void) | undefined
onMounted(() => {
  theme.value = store.get('theme', 'light')
  off = store.subscribe('theme', (t) => (theme.value = t ?? 'light'))
})
onBeforeUnmount(() => off?.())

const toggle = () => store.set('theme', theme.value === 'light' ? 'dark' : 'light')
</script>

<template>
  <p>
    Theme: <span data-testid="theme">{{ theme }}</span>
    <button @click="toggle">Toggle</button>
    <button @click="downloadCSV([{ theme }], 'theme.csv')">Download CSV</button>
  </p>
</template>
