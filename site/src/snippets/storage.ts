import { createStore } from 'frontstash/storage'

type Schema = {
  draft: { title: string; body: string }
  recent: string[]
}

const store = createStore<Schema>({
  namespace: 'myapp',
  version: 2,
  // v1 kept the list under `history`: rename it on the first read.
  migrate: (old, from) =>
    from === 1 && 'history' in (old as object)
      ? { recent: (old as { history: string[] }).history }
      : (old as Partial<Schema>),
  // Never throws: failures are reported here, and `set` returns false.
  onError: (error) => console.warn(error.code, error.message),
})

store.set('draft', { title: 'Hi', body: '…' }, { ttl: '7d' })
store.update('recent', (list = []) => [...list, 'item'].slice(-10))
store.subscribe('draft', (draft, source) => console.log(draft, source)) // 'local' | 'other-tab'
