# frontstash

> Typed browser storage with TTL, migrations and safe fallbacks, plus Excel-friendly CSV export and one-line file downloads. Zero dependencies, SSR-safe.

## 1. Название и уникальность

- **npm:** `frontstash` свободно (проверено 23.10.2026), `front-stash` тоже свободно.
- **PyPI:** не требуется, пакет только для браузера.
- Смысл названия: *stash* значит «припрятать». Пакет хранит данные на фронтенде и выгружает их пользователю в файл.

### Почему объединены хранилище, CSV и скачивание

Все три модуля работают с данными на стороне браузера и решают одну задачу: сохранить данные, локально или файлом у пользователя. У них общие требования: SSR-безопасность (никакого доступа к `window` при импорте), обработка ограничений браузеров и общий слой сериализации. Модули импортируются раздельно (`frontstash/storage`, `frontstash/csv`, `frontstash/download`).

## 2. Описания для публикации

**npm `description`:**
`Typed localStorage with TTL, migrations & safe fallbacks + Excel-friendly CSV export + file downloads. Zero deps, SSR-safe.`

**GitHub About:**
`🗄️ Store it, export it, download it: typed browser storage with TTL & migrations, CSV that opens correctly in Excel, one-line downloads.`

**Keywords:** `localstorage`, `sessionstorage`, `storage`, `ttl`, `typed`, `csv`, `excel`, `export`, `download`, `blob`, `bom`, `csv-injection`, `ssr`.

## 3. Полное описание пакета

### Проблема

**Хранилище.** `localStorage.setItem` бросает исключение в приватном режиме старых Safari, при переполнении квоты и в iframe с заблокированными cookies. `JSON.parse` падает на испорченных данных. TTL, версии формата данных и синхронизацию между вкладками каждый пишет сам. На сервере (Next.js, Nuxt) обращение к `localStorage` при импорте модуля ломает SSR.

**CSV.** Файл, собранный через `rows.map(r => r.join(','))`, в русскоязычном Excel открывается одной колонкой (Excel с русской локалью ждёт `;`), кириллица превращается в кракозябры без BOM, а значения с запятыми, кавычками и переносами строк ломают структуру. Кроме того, ячейки, начинающиеся с `=`, `+`, `-`, `@`, Excel выполняет как формулы: это уязвимость CSV injection, о которой почти никто не помнит.

**Скачивание.** Код `URL.createObjectURL` → `<a download>` → `click` → `revokeObjectURL` копируется из проекта в проект, часто без `revoke` (утечка памяти) или с `revoke` слишком рано (в Safari и Firefox скачивание отменяется).

### Решение

- `frontstash/storage`: типизированное хранилище с namespace, TTL, версиями и миграциями, безопасным fallback в память, обработкой квоты и подпиской на изменения (включая другие вкладки).
- `frontstash/csv`: корректный по RFC 4180 генератор CSV с режимом совместимости с Excel (BOM, автоматический выбор разделителя по локали), защитой от CSV injection и потоковой генерацией для больших объёмов.
- `frontstash/download`: скачивание строк, Blob, JSON и CSV одной функцией, с корректным освобождением ресурсов.

## 4. API

### 4.1 `frontstash/storage`

```ts
type Backend = 'local' | 'session' | 'memory' | StorageLike;
interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key(i: number): string | null; readonly length: number }

interface StoreOptions<S extends Record<string, unknown>> {
  namespace: string;                       // префикс ключей: "ns:key"
  backend?: Backend;                       // по умолчанию 'local'
  fallback?: 'memory' | 'none';            // если backend недоступен; по умолчанию 'memory'
  version?: number;                        // текущая версия формата данных
  migrate?: (old: unknown, fromVersion: number) => Partial<S> | undefined;
  serialize?: (v: unknown) => string;      // по умолчанию JSON с поддержкой Date, Map, Set, BigInt
  deserialize?: (s: string) => unknown;
  onQuotaExceeded?: 'evict-expired' | 'evict-lru' | 'throw'; // по умолчанию 'evict-expired'; если места не хватило, set возвращает false и вызывает onError, бросает только 'throw'
  onError?: (err: StashError) => void;     // испорченные данные, квота, недоступность
}

interface Store<S extends Record<string, unknown>> {
  get<K extends keyof S>(key: K): S[K] | undefined;
  get<K extends keyof S>(key: K, fallback: S[K]): S[K];
  set<K extends keyof S>(key: K, value: S[K], opts?: { ttl?: number | `${number}${'s' | 'm' | 'h' | 'd'}` }): boolean;
  update<K extends keyof S>(key: K, fn: (prev: S[K] | undefined) => S[K], opts?: { ttl?: number }): boolean;
  remove(key: keyof S): void;
  has(key: keyof S): boolean;
  keys(): (keyof S)[];
  clear(): void;                           // удаляет только ключи этого namespace
  purgeExpired(): number;
  subscribe<K extends keyof S>(key: K, cb: (value: S[K] | undefined, source: 'local' | 'other-tab') => void): () => void;
  readonly backend: 'local' | 'session' | 'memory' | 'custom'; // фактически используемый
}

function createStore<S extends Record<string, unknown>>(opts: StoreOptions<S>): Store<S>;
function isStorageAvailable(kind: 'local' | 'session'): boolean;
```

Формат записи: `{"v":1,"e":1735689600000,"d":<value>}`, где `v` хранит версию, `e` время истечения (опционально), `d` данные. Компактно и расширяемо.

### 4.2 `frontstash/csv`

```ts
interface Column<R> {
  key?: keyof R;
  header: string;
  value?: (row: R) => unknown;             // вычисляемое значение
  format?: (v: unknown) => string;         // например, форматирование дат и чисел
}

interface CsvOptions<R> {
  columns?: Column<R>[];                   // по умолчанию ключи первой строки
  delimiter?: ',' | ';' | '\t' | 'auto';   // 'auto': ';' для локалей с десятичной запятой (ru, de, fr…), иначе ','
  eol?: '\r\n' | '\n';                     // по умолчанию '\r\n' (RFC 4180)
  bom?: boolean;                           // по умолчанию true (нужно Excel для UTF-8)
  header?: boolean;                        // по умолчанию true
  quote?: 'auto' | 'all';                  // по умолчанию 'auto'
  injectionGuard?: boolean;                // по умолчанию true: префикс ' для =,+,-,@,\t,\r
  locale?: string;                         // для 'auto' и форматирования чисел; по умолчанию navigator.language или 'en'
  decimalSeparator?: 'auto' | '.' | ',';   // для чисел; 'auto' по локали
}

function toCSV<R extends object>(rows: Iterable<R>, opts?: CsvOptions<R>): string;
function toCSVStream<R extends object>(rows: Iterable<R> | AsyncIterable<R>, opts?: CsvOptions<R>): ReadableStream<string>;
function escapeCsvCell(value: unknown, opts?: Pick<CsvOptions<unknown>, 'delimiter' | 'injectionGuard' | 'quote'>): string;
```

### 4.3 `frontstash/download`

```ts
function downloadFile(data: string | Blob | ArrayBuffer | Uint8Array, filename: string, opts?: { mime?: string }): void;
function downloadJSON(value: unknown, filename: string, opts?: { space?: number }): void;
function downloadCSV<R extends object>(rows: Iterable<R>, filename: string, opts?: CsvOptions<R>): void;
function downloadURL(url: string, filename?: string): void;  // для same-origin и data:/blob: URL
function sanitizeFilename(name: string, opts?: { replacement?: string; maxLength?: number }): string;
```

## 5. Архитектура

```
frontstash/
├─ src/
│  ├─ shared/
│  │  ├─ env.ts            # isBrowser, ленивые геттеры window/document (SSR-safe)
│  │  ├─ serialize.ts      # JSON с типами: Date, Map, Set, BigInt, undefined в объектах
│  │  └─ errors.ts         # StashError с кодами: unavailable | quota | corrupt | migration_failed
│  ├─ storage/
│  │  ├─ probe.ts          # проверка доступности (тестовая запись/удаление), кэш результата
│  │  ├─ memory.ts         # MemoryStorage, совместимый со StorageLike
│  │  ├─ envelope.ts       # упаковка { v, e, d }, проверка TTL
│  │  ├─ evict.ts          # стратегии освобождения места
│  │  ├─ events.ts         # слушатель 'storage' + локальная шина для своей вкладки
│  │  └─ store.ts
│  ├─ csv/
│  │  ├─ escape.ts
│  │  ├─ locale.ts         # выбор разделителя по Intl.NumberFormat(locale).formatToParts
│  │  ├─ csv.ts
│  │  └─ stream.ts
│  └─ download/
│     ├─ download.ts
│     └─ filename.ts
└─ package.json            # exports: ".", "./storage", "./csv", "./download"; sideEffects: false
```

**Ключевые решения:**

- **SSR-безопасность.** Ни один модуль не обращается к `window`, `document`, `localStorage` при импорте. Доступ ленивый, в момент первого вызова. На сервере `createStore` с `fallback: 'memory'` работает в памяти, а `download*` выполняет no-op с предупреждением в dev-режиме.
- **Проверка доступности** выполняется пробной записью. Само наличие `window.localStorage` ничего не гарантирует: в Safari private старых версий объект есть, но `setItem` бросает исключение.
- **Синхронизация вкладок.** Событие `storage` не срабатывает в той же вкладке, поэтому для своей вкладки используется внутренняя шина. В итоге `subscribe` срабатывает одинаково для обоих источников, с флагом `source`.
- **Выбор разделителя CSV:** если десятичный разделитель локали — запятая, используется `;`. Так ведёт себя Excel, это определяется через `Intl` без таблиц локалей.
- **Защита от CSV injection** реализована по рекомендации OWASP: префикс `'` для значений, начинающихся с опасных символов. Числа (тип `number`) не экранируются, поэтому отрицательные числа остаются числами.
- **Скачивание:** `revokeObjectURL` вызывается через `setTimeout(…, 0)` после `click`, а для Safari с задержкой ~1 с. Элемент `<a>` добавляется в DOM, иначе Firefox не скачивает.
- **Бюджет размера:** storage ≤ 2,2 КБ (до v0.3 было 2 КБ, см. ADR 13), csv ≤ 1,2 КБ, download ≤ 0,6 КБ min+gzip. Бюджет модуля относится к типичному импорту (например, download без `downloadCSV`, который тянет за собой CSV-writer); полный subpath и корневой entry имеют собственные лимиты в `size-limit`.

## 6. Тест-план

### 6.1 Unit (Vitest + happy-dom)

- **storage:**
  - get/set/remove/has/keys/clear;
  - `clear` не трогает чужие namespace и ключи без префикса;
  - TTL: запись истекает; `get` после истечения возвращает fallback и удаляет запись; `purgeExpired` возвращает число удалённых; строковые TTL (`'15m'`, `'7d'`);
  - миграции: старая версия → `migrate` вызывается один раз, результат сохраняется с новой версией; `migrate` вернул `undefined` → запись удаляется; исключение в `migrate` → `onError(migration_failed)`, приложение не падает;
  - испорченные данные (невалидный JSON, чужой формат без конверта) → `onError(corrupt)`, `get` возвращает fallback;
  - сериализация: Date, Map, Set, BigInt проходят круг set → get без потерь;
  - квота: мок `setItem`, бросающий `QuotaExceededError` (включая вариант с `code 22` и `name 'NS_ERROR_DOM_QUOTA_REACHED'` для старых Firefox) → сначала вытесняются истёкшие записи, затем LRU (если включено), иначе `set` возвращает `false`;
  - недоступность: `localStorage` бросает исключение при доступе к свойству (SecurityError в sandbox iframe) → fallback на память, `store.backend === 'memory'`;
  - subscribe: локальные изменения, синтетическое событие `storage` из «другой вкладки», отписка.
- **csv:**
  - экранирование: запятые, точки с запятой, кавычки, `\n`, `\r\n`, ведущие и замыкающие пробелы, пустые строки, `null` и `undefined`;
  - injection guard для каждого опасного символа; числа не затрагиваются;
  - `delimiter: 'auto'` для `ru-RU`, `de-DE`, `en-US`, `en-GB`;
  - BOM присутствует или отсутствует;
  - колонки с `value` и `format`; порядок колонок;
  - поток: результат `toCSVStream` идентичен `toCSV`.
- **download:** проверка через шпионы: создан `<a>` с правильными `download` и `href`, вызван `click`, `revokeObjectURL` вызван после клика, элемент удалён; `sanitizeFilename` для запрещённых символов Windows, зарезервированных имён (`CON`, `NUL`), длины и юникода.

### 6.2 Property-based

- Для любых строк с любыми символами `parseCSV(toCSV(rows))` возвращает исходные `rows`. Эталонный парсер `papaparse` используется только в dev-зависимостях.
- Для любых значений, поддерживаемых сериализатором, круг set → get сохраняет значение.

### 6.3 Реальные браузеры (Playwright: Chromium, Firefox, WebKit)

- Реальное скачивание: событие `download` в Playwright, проверка имени файла и содержимого байт-в-байт (включая BOM).
- Синхронизация двух вкладок через реальное событие `storage`.
- Переполнение квоты реальными данными (~5–10 МБ) и проверка стратегии вытеснения.
- WebKit в ephemeral-контексте как приближение приватного режима.

### 6.4 Совместимость с Excel (автоматизированное приближение)

- В CI LibreOffice headless конвертирует сгенерированный CSV в XLSX с параметрами фильтра, имитирующими русскую локаль. Затем XLSX читается через SheetJS: проверяется число колонок, кириллица и то, что ячейки с `=SUM(...)` остались текстом.
- Ручной чек-лист перед мажорными релизами: Excel 365 Windows (RU и EN локаль), Excel для Mac, Numbers, Google Sheets (импорт).

### 6.5 SSR

- Тест в чистом Node без DOM: импорт всех модулей не бросает исключений; `createStore` работает в памяти; `download*` выполняет no-op.
- Smoke-тест в Next.js (app router) и Nuxt в `examples/` в рамках CI.

## 7. README для GitHub

````markdown
# 🗄️ frontstash

[![npm](https://img.shields.io/npm/v/frontstash)](https://www.npmjs.com/package/frontstash)
[![bundle size](https://img.shields.io/bundlephobia/minzip/frontstash)](https://bundlephobia.com/package/frontstash)
[![license](https://img.shields.io/npm/l/frontstash)](./LICENSE)

**Store it, export it, download it.** Typed browser storage that never crashes your app, CSV that opens correctly in Excel in any locale, and one-line file downloads. Zero dependencies, SSR-safe, ~4 kB total.

```bash
npm i frontstash
```

## Typed storage with TTL and migrations

```ts
import { createStore } from 'frontstash/storage';

type Schema = {
  theme: 'light' | 'dark';
  draft: { title: string; body: string };
  recent: string[];
};

const store = createStore<Schema>({ namespace: 'myapp', version: 2,
  migrate: (old, from) => from === 1 ? { recent: (old as any).history ?? [] } : undefined,
});

store.set('draft', { title: 'Hi', body: '…' }, { ttl: '7d' });
store.get('theme', 'light');                  // typed: 'light' | 'dark'
store.subscribe('theme', (t) => applyTheme(t)); // fires for this tab and other tabs
```

- Never throws: private mode, full quota, sandboxed iframes and corrupted data fall back gracefully
- `Date`, `Map`, `Set`, `BigInt` survive the round trip
- Works during SSR (falls back to memory)

## CSV that Excel actually understands

```ts
import { downloadCSV } from 'frontstash';

downloadCSV(orders, 'orders.csv', {
  columns: [
    { key: 'id', header: 'ID' },
    { key: 'customer', header: 'Customer' },
    { header: 'Total', value: (o) => o.total },
  ],
});
```

- UTF-8 BOM so non-Latin text isn't garbled
- Picks `;` or `,` automatically based on the user's locale, like Excel does
- RFC 4180 quoting for commas, quotes and line breaks
- **CSV injection protection** on by default (cells starting with `=`, `+`, `-`, `@`)
- Streaming mode for large exports: `toCSVStream(rows)`

## Downloads in one line

```ts
import { downloadFile, downloadJSON } from 'frontstash/download';

downloadJSON(state, 'backup.json');
downloadFile(blob, 'report.pdf');
```

Object URLs are revoked at the right moment, filenames are sanitized.

## API

| Import | Functions |
|---|---|
| `frontstash/storage` | `createStore`, `isStorageAvailable` |
| `frontstash/csv` | `toCSV`, `toCSVStream`, `escapeCsvCell` |
| `frontstash/download` | `downloadFile`, `downloadJSON`, `downloadCSV`, `downloadURL`, `sanitizeFilename` |

## License

MIT © Your Name
````

## 8. Особенности для npm

```json
{
  "name": "frontstash",
  "description": "Typed localStorage with TTL, migrations & safe fallbacks + Excel-friendly CSV export + file downloads. Zero deps, SSR-safe.",
  "keywords": ["localstorage", "sessionstorage", "storage", "ttl", "typed", "csv", "excel", "export", "download", "csv-injection", "ssr"],
  "sideEffects": false,
  "browser": true,
  "exports": {
    ".":           { "types": "./dist/index.d.ts",    "import": "./dist/index.js",    "require": "./dist/index.cjs" },
    "./storage":   { "types": "./dist/storage.d.ts",  "import": "./dist/storage.js",  "require": "./dist/storage.cjs" },
    "./csv":       { "types": "./dist/csv.d.ts",      "import": "./dist/csv.js",      "require": "./dist/csv.cjs" },
    "./download":  { "types": "./dist/download.d.ts", "import": "./dist/download.js", "require": "./dist/download.cjs" }
  }
}
```

Модуль `csv` работает и в Node (генерация CSV на сервере). Это стоит отметить в README отдельной строкой: дополнительная аудитория.

## 9. PyPI

Не применимо: пакет решает браузерные задачи. Для Python есть встроенный модуль `csv`. Задачу «CSV для Excel с BOM и защитой от injection» в Python можно вынести в маленький пакет позже (см. план расширения), но это отдельный продукт.

## 10. План расширения

### Этап 1: MVP (v0.1–v0.3)

1. **v0.1:** `download` и `csv` (самая острая боль, быстрый результат).
2. **v0.2:** `storage` без миграций: namespace, TTL, fallback, quota.
3. **v0.3:** миграции, subscribe, синхронизация вкладок, расширенная сериализация.

### Этап 2: развитие модулей

- **`frontstash/storage`:**
  - валидация через Standard Schema (`schema: { theme: z.enum([...]) }`): невалидные данные считаются испорченными;
  - бэкенд IndexedDB с тем же API, но асинхронным (`createAsyncStore`) для больших данных и Blob. Минимальная обёртка над IDB без зависимостей;
  - шифрование значений через WebCrypto (`encrypt: { key }`) для чувствительных черновиков. В README обязательно честно описать, от чего это защищает (физический доступ к диску) и от чего нет (XSS);
  - сжатие больших значений через `CompressionStream` (асинхронный режим);
  - адаптер cookies для данных, которые нужны серверу при SSR.
- **`frontstash/csv`:**
  - парсер `parseCSV` с автоопределением разделителя и кодировки, включая Windows-1251 через `TextDecoder('windows-1251')`, для импорта файлов, которые пользователи присылают из 1С и старого Excel. Сильная ниша для русскоязычной аудитории;
  - экспорт в XLSX без зависимостей (минимальный генератор SpreadsheetML, только данные и базовые типы ячеек). Это закрывает вопрос «а можно сразу в Excel?» без 500 КБ SheetJS. Вынести отдельным subpath `frontstash/xlsx`, чтобы не раздувать остальное;
  - типизированные колонки: даты в ISO или по локали, числа с локальным десятичным разделителем.
- **`frontstash/download`:**
  - `downloadZip(files)` с минимальным ZIP-генератором (store без сжатия или deflate через `CompressionStream`);
  - потоковое сохранение больших файлов через File System Access API с fallback;
  - `copyToClipboard(text | blob)` с fallback на `execCommand`: из той же категории «браузерных выгрузок».

### Этап 3: интеграции

- **`@frontstash/react`:** `useStored(store, 'theme')` на `useSyncExternalStore` (корректно для SSR и concurrent rendering).
- **`@frontstash/vue`:** `useStored` как `ref` с двусторонней синхронизацией.
- Адаптеры для Zustand persist и Pinia persist, чтобы получить их хранилища с TTL и миграциями.

### Этап 4: продвижение

- Демо-страница: кнопки «скачать CSV наивно» и «скачать через frontstash» с инструкцией открыть оба файла в Excel. Наглядная разница лучше любого текста.
- Статья о CSV injection с примером атаки (безопасным) и тем, как пакет её закрывает: такие статьи хорошо расходятся среди безопасников и тимлидов.
- Статья на Хабре «Почему ваш CSV открывается в одну колонку» для русскоязычной аудитории.

### Метрики

Загрузки, доля issues про конкретные браузеры (цель: стабильный ноль открытых багов по WebKit), обращения про XLSX как сигнал приоритета для `frontstash/xlsx`.
