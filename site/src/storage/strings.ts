// The storage demo's text in English and Russian. Text in `backticks` is rendered as inline code.
// Lines that show code (`store.set(…) → false`) are the same in both languages.

export interface StorageStrings {
  privacy: string
  reload: {
    title: string
    intro: string
    titleLabel: string
    bodyLabel: string
    reload: string
    ttlIntro: string
    ttlSave: string
    ttlNone: string
    ttlLeft: (seconds: number) => string
    ttlGone: string
  }
  migration: {
    title: string
    intro: string
    writeV1: string
    openV2: string
    before: string
    after: string
    value: string
    nothing: string
  }
  quota: {
    title: string
    intro: string
    expired: string
    lru: string
    full: string
    before: (keys: string, used: string) => string
    removed: (keys: string) => string
    after: (keys: string, used: string) => string
    none: string
    privateTitle: string
    privateIntro: string
    available: string
    fallback: string
    fallbackNote: string
    advice: string
  }
  sync: {
    title: string
    intro: string
    open: string
    label: string
    save: string
    log: string
  }
  async: {
    title: string
    intro: string
    save: string
    encrypt: string
    encryptNote: string
    none: string
    stored: (bytes: string, type: string, time: string, firstLine: string) => string
    secretOk: (text: string) => string
    secretCorrupt: string
    error: (code: string) => string
  }
  clear: string
  cleared: string
}

export const STRINGS: Record<'en' | 'ru', StorageStrings> = {
  en: {
    privacy:
      'Demo data stays in this browser’s storage for `nightlightmare.github.io` until you press “Clear demo data”: under keys starting with `frontstash-demo` and in the IndexedDB database `frontstash-demo`. Nothing else on the site is touched.',
    reload: {
      title: '1. Survives reload',
      intro:
        'A typed draft, `createStore<{ draft: { title: string; body: string } }>`, saved on every keystroke. Type something and reload the page.',
      titleLabel: 'Title',
      bodyLabel: 'Text',
      reload: 'Reload page',
      ttlIntro:
        "A key saved with `{ ttl: '30s' }` reads as missing once it expires, and the expired entry is removed.",
      ttlSave: 'Save a key for 30 seconds',
      ttlNone: 'No key with a TTL saved.',
      ttlLeft: (s) => `The key expires in ${s} s.`,
      ttlGone: "Expired: `store.get('code')` now returns `undefined`.",
    },
    migration: {
      title: '2. Migrations',
      intro:
        'Version 1 of an app saved `profile` as `{ name }`; version 2 wants `{ first, last }`. Write the old record, then open the store with `version: 2` and `migrate`: each old record is upgraded once, on first use.',
      writeV1: 'Write v1 data',
      openV2: 'Open as v2',
      before: 'Stored before',
      after: 'Stored after',
      value: "`store.get('profile')` returns",
      nothing: '(nothing stored)',
    },
    quota: {
      title: '3. Quota and private mode',
      intro:
        'These stores write to an in-page `StorageLike` with a 4 KB quota (4 096 characters of keys and values), so the demo never fills the real `localStorage`. Each run writes three entries of 1 000 characters and then one that does not fit.',
      expired: 'evict-expired',
      lru: 'evict-lru',
      full: 'Nothing to evict',
      before: (keys, used) => `Before: ${keys} (${used} of 4 096 characters)`,
      removed: (keys) => `Removed to make room: ${keys}`,
      after: (keys, used) => `After: ${keys} (${used} of 4 096 characters)`,
      none: 'none',
      privateTitle: 'Private mode and blocked storage',
      privateIntro:
        'Old Safari private windows, sandboxed iframes and strict privacy settings block storage: `setItem` throws, or even reading `localStorage` does. A store probes once with `isStorageAvailable` and falls back to memory, so the app keeps working for this visit.',
      available: 'In this tab:',
      fallback: 'Block sessionStorage and create a store on it',
      fallbackNote:
        "The button makes `sessionStorage.setItem` throw in this tab, as Safari’s private mode did, and then creates a store with `backend: 'session'`.",
      advice:
        'To see the real thing, open this page in a private window: where the browser blocks storage there, the line above reads `false`.',
    },
    sync: {
      title: '4. Tab sync',
      intro:
        '`subscribe` fires for writes in this tab (`local`) and in other tabs of this browser (`other-tab`, through the `storage` event). Open a second tab and save a message in either.',
      open: 'Open this page in another tab',
      label: 'Message',
      save: 'Save',
      log: '`subscribe` log',
    },
    async: {
      title: '5. Large values in IndexedDB',
      intro:
        '`createAsyncStore` has the same API over IndexedDB, where values are structured clones: a `Blob` is stored as it is. Save one and reload the page: it is read back.',
      save: 'Generate and save a Blob',
      encrypt: 'Also save an encrypted copy of its first line',
      encryptNote:
        'The copy is encrypted with AES-GCM under a non-extractable `CryptoKey` generated for this visit and kept only in memory. After a reload that key is gone and a new one is made, so the old record reads as `corrupt`: encryption protects data at rest only while the key is kept somewhere else. (Encryption works on serialized values, so the copy is the Blob’s text, not the Blob.)',
      none: 'No Blob stored yet.',
      stored: (bytes, type, time, line) =>
        `Read back: a Blob of ${bytes} bytes, ${type}, saved at ${time}. First line: “${line}”.`,
      secretOk: (text) => `Encrypted copy read back with this visit’s key: “${text}”.`,
      secretCorrupt:
        'The encrypted copy from an earlier visit reads as `corrupt`: this visit has a new key.',
      error: (code) => `onError: \`${code}\``,
    },
    clear: 'Clear demo data',
    cleared:
      'Removed every `frontstash-demo*` key and the `frontstash-demo` database. Other keys on this site are untouched.',
  },
  ru: {
    privacy:
      'Данные демонстрации остаются в хранилище этого браузера для `nightlightmare.github.io`, пока вы не нажмёте «Удалить данные демонстрации»: под ключами, начинающимися с `frontstash-demo`, и в базе IndexedDB `frontstash-demo`. Ничего другого на сайте демонстрация не трогает.',
    reload: {
      title: '1. Переживает перезагрузку',
      intro:
        'Типизированный черновик, `createStore<{ draft: { title: string; body: string } }>`, сохраняется при каждом нажатии клавиши. Напишите что-нибудь и перезагрузите страницу.',
      titleLabel: 'Заголовок',
      bodyLabel: 'Текст',
      reload: 'Перезагрузить страницу',
      ttlIntro:
        "Ключ, сохранённый с `{ ttl: '30s' }`, после истечения срока читается как отсутствующий, а просроченная запись удаляется.",
      ttlSave: 'Сохранить ключ на 30 секунд',
      ttlNone: 'Ключ с TTL не сохранён.',
      ttlLeft: (s) => `Ключ истечёт через ${s} с.`,
      ttlGone: "Срок истёк: `store.get('code')` теперь возвращает `undefined`.",
    },
    migration: {
      title: '2. Миграции',
      intro:
        'Версия 1 приложения сохраняла `profile` как `{ name }`, версии 2 нужно `{ first, last }`. Запишите старую запись и откройте хранилище с `version: 2` и `migrate`: каждая старая запись обновляется один раз, при первом обращении.',
      writeV1: 'Записать данные v1',
      openV2: 'Открыть как v2',
      before: 'Было в хранилище',
      after: 'Стало в хранилище',
      value: "`store.get('profile')` возвращает",
      nothing: '(ничего не сохранено)',
    },
    quota: {
      title: '3. Квота и приватный режим',
      intro:
        'Эти хранилища пишут в `StorageLike` внутри страницы с квотой 4 КБ (4 096 символов ключей и значений), поэтому демонстрация никогда не заполняет настоящий `localStorage`. Каждый запуск пишет три записи по 1 000 символов, а затем одну, которая не помещается.',
      expired: 'evict-expired',
      lru: 'evict-lru',
      full: 'Нечего удалять',
      before: (keys, used) => `До: ${keys} (${used} из 4 096 символов)`,
      removed: (keys) => `Удалено, чтобы освободить место: ${keys}`,
      after: (keys, used) => `После: ${keys} (${used} из 4 096 символов)`,
      none: 'ничего',
      privateTitle: 'Приватный режим и заблокированное хранилище',
      privateIntro:
        'Старые приватные окна Safari, изолированные iframe и строгие настройки приватности блокируют хранилище: `setItem` бросает исключение, а иногда и само чтение `localStorage`. Хранилище один раз проверяет доступность через `isStorageAvailable` и переходит на память, так что приложение продолжает работать в этом визите.',
      available: 'В этой вкладке:',
      fallback: 'Заблокировать sessionStorage и создать на нём хранилище',
      fallbackNote:
        "Кнопка заставляет `sessionStorage.setItem` бросать исключение в этой вкладке, как в приватном режиме Safari, и затем создаёт хранилище с `backend: 'session'`.",
      advice:
        'Чтобы увидеть это вживую, откройте страницу в приватном окне: там, где браузер блокирует хранилище, строка выше покажет `false`.',
    },
    sync: {
      title: '4. Синхронизация вкладок',
      intro:
        '`subscribe` срабатывает на записи в этой вкладке (`local`) и в других вкладках этого браузера (`other-tab`, через событие `storage`). Откройте вторую вкладку и сохраните сообщение в любой из них.',
      open: 'Открыть эту страницу в другой вкладке',
      label: 'Сообщение',
      save: 'Сохранить',
      log: 'Журнал `subscribe`',
    },
    async: {
      title: '5. Большие значения в IndexedDB',
      intro:
        '`createAsyncStore` даёт тот же API поверх IndexedDB, где значения хранятся как структурированные копии: `Blob` сохраняется как есть. Сохраните его и перезагрузите страницу: он прочитается обратно.',
      save: 'Создать и сохранить Blob',
      encrypt: 'Также сохранить зашифрованную копию его первой строки',
      encryptNote:
        'Копия шифруется AES-GCM неизвлекаемым ключом `CryptoKey`, созданным для этого визита и хранящимся только в памяти. После перезагрузки ключа больше нет, создаётся новый, и старая запись читается как `corrupt`: шифрование защищает данные на диске, только пока ключ хранится где-то ещё. (Шифруются сериализованные значения, поэтому копия — это текст Blob, а не сам Blob.)',
      none: 'Blob ещё не сохранён.',
      stored: (bytes, type, time, line) =>
        `Прочитано: Blob размером ${bytes} байт, ${type}, сохранён в ${time}. Первая строка: «${line}».`,
      secretOk: (text) => `Зашифрованная копия прочитана ключом этого визита: «${text}».`,
      secretCorrupt:
        'Зашифрованная копия из прошлого визита читается как `corrupt`: у этого визита новый ключ.',
      error: (code) => `onError: \`${code}\``,
    },
    clear: 'Удалить данные демонстрации',
    cleared:
      'Удалены все ключи `frontstash-demo*` и база `frontstash-demo`. Остальные ключи этого сайта не тронуты.',
  },
}
