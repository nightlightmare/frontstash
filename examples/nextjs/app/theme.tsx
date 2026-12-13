'use client'
// A client component is rendered on the server too: frontstash must not touch browser globals
// at import time or when a store is created.
import { useSyncExternalStore } from 'react'
import { downloadCSV } from 'frontstash/download'
import { createStore } from 'frontstash/storage'

type Schema = { theme: 'light' | 'dark' }
const store = createStore<Schema>({ namespace: 'example' })

const subscribe = (cb: () => void) => store.subscribe('theme', cb)
const getTheme = () => store.get('theme', 'light')
// The server (and the first client render) use the default, so hydration always matches.
const getServerTheme = () => 'light' as const

export function Theme() {
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme)
  return (
    <p>
      Theme: <span data-testid="theme">{theme}</span>{' '}
      <button onClick={() => store.set('theme', theme === 'light' ? 'dark' : 'light')}>
        Toggle
      </button>{' '}
      <button onClick={() => downloadCSV([{ theme }], 'theme.csv')}>Download CSV</button>
    </p>
  )
}
