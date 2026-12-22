// The storage page's interactive demo (docs/spec.md §4.1, docs/design/promo.md Q16, Q20, Q31):
// five panels and "Clear demo data". Every key starts with `frontstash-demo` and the async store
// uses the IndexedDB database `frontstash-demo`, so the demo never touches the data of the other
// project sites on nightlightmare.github.io. Nothing writes to the real storage until it is full.
import { createAsyncStore, createStore, isStorageAvailable } from 'frontstash/storage'
import { button, h, int, mount, p, pageLang, panel, rich, setRich } from '../panel'
import { clearDemoKeys, deleteDatabase, DEMO_DATABASE, DEMO_PREFIX } from './clear'
import { openV2, PROFILE_KEY, v1Envelope } from './migration'
import { runQuotaScenario, type QuotaScenario } from './quota'
import { STRINGS } from './strings'

const lang = pageLang()
const t = STRINGS[lang]

/** The real `localStorage`, or `undefined` where even reading it throws. */
function local(): Storage | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

/** A raw item of the real `localStorage`, for showing what the store wrote. */
function rawItem(key: string): string | null {
  try {
    return local()?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** What "Clear demo data" resets in the panels. */
const resets: (() => void)[] = []

// 1. Survives reload ----------------------------------------------------------------------------

interface Draft {
  title: string
  body: string
}

const store = createStore<{ draft: Draft; code: { savedAt: number } }>({ namespace: DEMO_PREFIX })
const TTL_MS = 30_000

function reloadPanel(): HTMLElement {
  const draft = store.get('draft', { title: '', body: '' })
  const title = h('input', { id: 'draft-title', type: 'text', autocomplete: 'off' })
  const body = h('textarea', { id: 'draft-body', rows: '4' })
  title.value = draft.title
  body.value = draft.body
  const save = (): boolean => store.set('draft', { title: title.value, body: body.value })
  title.addEventListener('input', save)
  body.addEventListener('input', save)

  // The countdown text changes at most once a second: the interval only shows whole seconds.
  const status = h('p', { id: 'ttl-status' })
  let shown = ''
  let seen = false
  let timer: ReturnType<typeof setInterval> | undefined
  const show = (text: string): void => {
    if (text !== shown) setRich(status, (shown = text))
  }
  const tick = (): void => {
    const code = store.get('code')
    if (code) {
      seen = true
      show(t.reload.ttlLeft(Math.max(1, Math.ceil((code.savedAt + TTL_MS - Date.now()) / 1000))))
      return
    }
    show(seen ? t.reload.ttlGone : t.reload.ttlNone)
    clearInterval(timer)
    timer = undefined
  }
  const watch = (): void => {
    tick()
    timer ??= setInterval(tick, 1000)
  }
  watch()
  resets.push(() => {
    title.value = body.value = ''
    seen = false
    tick()
  })

  return panel(
    'reload',
    t.reload.title,
    p(t.reload.intro),
    h('label', { for: 'draft-title' }, t.reload.titleLabel),
    title,
    h('label', { for: 'draft-body' }, t.reload.bodyLabel),
    body,
    h(
      'div',
      { class: 'actions' },
      button('reload-page', t.reload.reload, () => location.reload()),
    ),
    p(t.reload.ttlIntro),
    button('ttl-save', t.reload.ttlSave, () => {
      store.set('code', { savedAt: Date.now() }, { ttl: '30s' })
      watch()
    }),
    status,
  )
}

// 2. Migrations ---------------------------------------------------------------------------------

function migrationPanel(): HTMLElement {
  const before = h('pre', { id: 'migration-before' })
  const after = h('pre', { id: 'migration-after' })
  const value = h('pre', { id: 'migration-value' })
  const show = (el: HTMLElement, text: string | null): void => {
    el.textContent = text ?? t.migration.nothing
  }
  const reset = (): void => {
    show(before, rawItem(PROFILE_KEY))
    show(after, null)
    show(value, null)
  }
  reset()
  resets.push(reset)
  return panel(
    'migration',
    t.migration.title,
    p(t.migration.intro),
    h(
      'div',
      { class: 'actions' },
      button('migration-write', t.migration.writeV1, () => {
        try {
          local()?.setItem(PROFILE_KEY, v1Envelope())
        } catch {
          // Blocked storage: the panel shows that nothing was stored.
        }
        reset()
      }),
      button('migration-open', t.migration.openV2, () => {
        show(before, rawItem(PROFILE_KEY))
        const profile = openV2().get('profile')
        show(after, rawItem(PROFILE_KEY))
        show(value, profile === undefined ? 'undefined' : JSON.stringify(profile, null, 2))
      }),
    ),
    h('h4', {}, t.migration.before),
    before,
    h('h4', {}, t.migration.after),
    after,
    h('h4', {}, rich(t.migration.value)),
    value,
  )
}

// 3. Quota and private mode ---------------------------------------------------------------------

/** Makes `sessionStorage.setItem` throw in this tab, like Safari's old private mode. Once. */
let blocked = false
function blockSessionStorage(): void {
  if (blocked) return
  blocked = true
  // oxlint-disable-next-line typescript/unbound-method -- called with `this` below
  const setItem = Storage.prototype.setItem
  Storage.prototype.setItem = function (this: Storage, key: string, value: string): void {
    if (this === sessionStorage) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    setItem.call(this, key, value)
  }
}

/** The `onError` calls of a run, one per line. */
const errors = (codes: string[]): string =>
  codes.map((code) => `onError(StashError('${code}'))`).join('\n') || 'onError: —'

function quotaPanel(): HTMLElement {
  const log = h('pre', { id: 'quota-log', class: 'log', 'aria-live': 'polite' })
  const list = (keys: string[]): string => keys.join(', ') || t.quota.none
  const run = async (scenario: QuotaScenario): Promise<void> => {
    const r = await runQuotaScenario(scenario)
    log.textContent = [
      `onQuotaExceeded: '${scenario === 'evict-lru' ? 'evict-lru' : 'evict-expired'}'`,
      t.quota.before(list(r.before.keys), int(r.before.used)),
      `store.set('${r.write.key}', 'y'.repeat(${r.write.size})) → ${r.ok}`,
      t.quota.removed(list(r.removed)),
      t.quota.after(list(r.after.keys), int(r.after.used)),
      errors(r.errors),
    ].join('\n')
  }

  const fallbackLog = h('pre', { id: 'fallback-log', class: 'log', 'aria-live': 'polite' })
  const fallback = (): void => {
    blockSessionStorage()
    const codes: string[] = []
    const session = createStore<{ draft: string }>({
      namespace: `${DEMO_PREFIX}-fallback`,
      backend: 'session',
      onError: (err) => codes.push(err.code),
    })
    const ok = session.set('draft', 'hello')
    fallbackLog.textContent = [
      `isStorageAvailable('session') → ${isStorageAvailable('session')}`,
      errors(codes),
      `store.set('draft', 'hello') → ${ok}`,
      `store.backend → '${session.backend}'`,
    ].join('\n')
  }

  return panel(
    'quota',
    t.quota.title,
    p(t.quota.intro),
    h(
      'div',
      { class: 'actions' },
      button('quota-expired', t.quota.expired, () => run('evict-expired')),
      button('quota-lru', t.quota.lru, () => run('evict-lru')),
      button('quota-full', t.quota.full, () => run('quota')),
    ),
    log,
    h('h4', {}, t.quota.privateTitle),
    p(t.quota.privateIntro),
    p(`${t.quota.available} \`isStorageAvailable('local') → ${isStorageAvailable('local')}\``, {
      id: 'local-available',
    }),
    p(t.quota.advice),
    p(t.quota.fallbackNote),
    button('fallback-run', t.quota.fallback, fallback),
    fallbackLog,
  )
}

// 4. Tab sync -----------------------------------------------------------------------------------

function syncPanel(): HTMLElement {
  const sync = createStore<{ message: string }>({ namespace: `${DEMO_PREFIX}-sync` })
  const input = h('input', { id: 'sync-message', type: 'text', autocomplete: 'off' })
  input.value = sync.get('message', '')
  const log = h('ol', { id: 'sync-log', class: 'log', 'aria-live': 'polite' })
  sync.subscribe('message', (value, source) => {
    log.prepend(
      h('li', {}, rich(`\`${JSON.stringify(value) ?? 'undefined'}\`, source: \`'${source}'\``)),
    )
    log.children[20]?.remove()
  })
  const form = h(
    'form',
    { class: 'actions' },
    h('label', { for: 'sync-message' }, t.sync.label),
    input,
    h('button', { id: 'sync-save', type: 'submit' }, t.sync.save),
  )
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    sync.set('message', input.value)
  })
  return panel(
    'sync',
    t.sync.title,
    p(t.sync.intro),
    h(
      'p',
      {},
      h(
        'a',
        { id: 'sync-open', href: location.pathname, target: '_blank', rel: 'noopener' },
        t.sync.open,
      ),
    ),
    form,
    h('h4', { id: 'sync-log-heading' }, rich(t.sync.log)),
    log,
  )
}

// 5. Large values -------------------------------------------------------------------------------

function asyncPanel(): HTMLElement {
  const status = h('p', { id: 'blob-status', 'aria-live': 'polite' })
  const secretStatus = h('p', { id: 'secret-status', 'aria-live': 'polite' })
  const encrypt = h('input', { id: 'blob-encrypt', type: 'checkbox' })

  const files = createAsyncStore<{ file: { blob: Blob; savedAt: Date } }>({
    namespace: DEMO_PREFIX,
    database: DEMO_DATABASE,
    onError: (err) => setRich(status, t.async.error(err.code)),
  })
  // A key for this visit only: non-extractable, never stored, so it is gone after a reload.
  let key: Promise<CryptoKey> | undefined
  let secretError: string | undefined
  const secrets = createAsyncStore<{ line: string }>({
    namespace: `${DEMO_PREFIX}-secret`,
    database: DEMO_DATABASE,
    encrypt: {
      key: () =>
        (key ??= crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
          'encrypt',
          'decrypt',
        ])),
    },
    onError: (err) => (secretError = err.code),
  })

  const showFile = async (): Promise<void> => {
    const file = await files.get('file')
    if (!file) return setRich(status, t.async.none)
    const text = await file.blob.text()
    const time = file.savedAt.toLocaleTimeString(lang)
    setRich(
      status,
      t.async.stored(int(file.blob.size), file.blob.type, time, text.slice(0, text.indexOf('\n'))),
    )
  }
  const showSecret = async (): Promise<void> => {
    secretError = undefined
    const line = await secrets.get('line')
    if (line !== undefined) setRich(secretStatus, t.async.secretOk(line))
    else if (secretError === 'corrupt') setRich(secretStatus, t.async.secretCorrupt)
    else if (secretError) setRich(secretStatus, t.async.error(secretError))
    else secretStatus.textContent = ''
  }
  const save = async (): Promise<void> => {
    const line = `frontstash demo file, ${new Date().toISOString()}`
    const rows = Array.from({ length: 2000 }, (_, i) => `${i + 1},item ${i + 1},${(i * 7) % 1000}`)
    const blob = new Blob([`${line}\nid,item,amount\n${rows.join('\n')}\n`], { type: 'text/csv' })
    await files.set('file', { blob, savedAt: new Date() })
    if (encrypt.checked) await secrets.set('line', line)
    await showFile()
    await showSecret()
  }

  void showFile().then(showSecret)
  resets.push(() => {
    setRich(status, t.async.none)
    secretStatus.textContent = ''
  })

  return panel(
    'large',
    t.async.title,
    p(t.async.intro),
    h('label', { class: 'check' }, encrypt, t.async.encrypt),
    p(t.async.encryptNote, { class: 'note' }),
    button('blob-save', t.async.save, save),
    status,
    secretStatus,
  )
}

// Clear demo data -------------------------------------------------------------------------------

function clearPanel(): HTMLElement {
  const status = h('p', { id: 'clear-status', role: 'status' })
  return h(
    'div',
    { class: 'panel' },
    button('clear-demo', t.clear, async () => {
      const storage = local()
      if (storage) clearDemoKeys(storage)
      await deleteDatabase(DEMO_DATABASE)
      for (const reset of resets) reset()
      setRich(status, t.cleared)
    }),
    status,
  )
}

/** Fills the page's `#demo` section. */
export function mountStorageDemo(): void {
  mount(
    p(t.privacy, { class: 'note', id: 'demo-privacy' }),
    reloadPanel(),
    migrationPanel(),
    quotaPanel(),
    syncPanel(),
    asyncPanel(),
    clearPanel(),
  )
}
