// Every string the demo site shows, in English and Russian (ADR 24). pages.mjs writes them into
// the static HTML; test/site/i18n.test.ts checks that both languages have the same keys and no
// empty strings. Text in `backticks` is rendered as inline code.

export const LANGS = ['en', 'ru']

/** Page ids in navigation order; `csv` is the home page (see `pagePath` in pages.mjs). */
export const PAGES = ['csv', 'xlsx', 'import', 'storage', 'download']

/** The maintainer's other packages, for the footer's "More from nightlightmare" list. */
export const MORE = ['llmmend', 'promisepilot', 'russkit']

export const STRINGS = {
  en: {
    langName: 'English',
    skip: 'Skip to content',
    tagline: 'Typed browser storage, CSV and XLSX that open correctly in Excel, one-line downloads',
    navLabel: 'Pages',
    languageLabel: 'Language',
    nav: {
      csv: 'CSV export',
      xlsx: 'XLSX export',
      import: 'CSV import',
      storage: 'Storage',
      download: 'Downloads',
    },
    title: {
      csv: 'Why your CSV opens in one column in Excel, and how to export it correctly',
      xlsx: 'Export XLSX from the browser without SheetJS',
      import: 'Import CSV from Excel and 1C in the browser: encoding, delimiter, dates',
      storage: 'localStorage that never crashes: private mode, quota, migrations',
      download: 'Download files from the browser: ZIP, large files, clipboard',
    },
    h1: {
      csv: 'Why your CSV opens in one column in Excel, and how to export it correctly',
      xlsx: 'Export XLSX from the browser without SheetJS',
      import: 'Import CSV from Excel and 1C in the browser',
      storage: 'localStorage that never crashes your app',
      download: 'Download files from the browser: ZIP, large files, clipboard',
    },
    description: {
      csv: 'A CSV built with join(",") opens in one column or with garbled letters in Excel. See why, and export CSV that opens correctly in every locale.',
      xlsx: 'Build a real .xlsx workbook in the browser with typed numbers and dates, no SheetJS: a small generator whose files open the same in every Excel locale.',
      import:
        'Read CSV files saved by Excel or 1C in the browser: detect windows-1251 or UTF-8, the ; or , delimiter, and get rows as objects.',
      storage:
        'Typed localStorage with TTL, migrations and tab sync that survives private mode, a full quota and corrupted data without crashing your app.',
      download:
        'Download JSON and files with one line, zip several files, save a large stream straight to disk and copy text to the clipboard from the browser.',
    },
    intro: {
      csv: [
        'The usual CSV export is `rows.map((r) => r.join(",")).join("\\n")`, saved as `text/csv`. It looks fine in a text editor. Then someone double-clicks it, and Excel shows everything in column A, turns Cyrillic and umlauts into mojibake, splits a comment with a comma over three columns and runs a cell starting with `=` as a formula.',
        'Excel guesses. Without a byte order mark it reads the file in the system code page (Windows-1252 in the US and Germany, Windows-1251 in Russia), not UTF-8. It splits rows on the list separator of the region settings: `,` where the decimal separator is a dot, `;` where it is a comma, as in Germany and Russia. And it evaluates anything that looks like a formula.',
        "frontstash writes UTF-8 with a BOM, picks `;` or `,` from the locale the way Excel does, writes numbers with the matching decimal separator, quotes fields per RFC 4180 and puts a `'` before text cells that would run as formulas, while negative numbers stay numbers.",
      ],
      xlsx: [
        "CSV cannot say what a cell is. `007` loses its zeros, a long order number turns into `1.23E+15`, and a date is whatever the reader's locale makes of it. An `.xlsx` workbook stores types, so it opens the same in every Excel locale with no delimiter or encoding to guess.",
        "The usual way to write one in the browser is SheetJS, which is large because it also reads and styles every spreadsheet format. frontstash/xlsx only writes data: inline text cells that can never be formulas, typed numbers, booleans and real dates shown in the reader's date format, in a ZIP made with the browser's own `CompressionStream`.",
        "Excel's limits (1 048 576 rows, 16 384 columns, 32 767 characters in a cell) are enforced with an error instead of a silently cut file.",
      ],
      import: [
        'People upload what their software saves. Excel on a Russian Windows saves CSV in Windows-1251 with `;`; 1C does the same; Excel for Mac and Google Sheets save UTF-8 with `,`. Read such a file as UTF-8 and every Cyrillic letter turns into a replacement character; split it on `,` and every row is one cell.',
        "frontstash's `parseCSV` takes the file's bytes and works out the rest: the encoding from the BOM, strict UTF-8, or the share of Cyrillic bytes (Windows-1251 versus Windows-1252), and the delimiter that occurs the same number of times on most of the first records, so decimal commas do not fool it.",
        'Parsing is lenient like Excel: stray quotes stay text, nothing is trimmed or converted, and it never throws on content. You get rows as objects keyed by the header, plus the detected encoding and delimiter to show the user.',
      ],
      storage: [
        '`localStorage.setItem` throws when the quota is full and in some private modes and sandboxed iframes; `JSON.parse` throws on a value someone edited by hand; and a renamed field in the next release breaks every user who has the old shape saved. Each of these crashes an app that called storage directly.',
        "frontstash's `createStore` never throws. Every key is typed, `set` returns `false` and reports the reason through `onError`, a full quota first frees expired entries, an unavailable storage falls back to memory, and data saved by an older version passes through your `migrate` function once.",
        'Values carry an optional TTL (`30s`, `15m`, `2h`, `7d`), `Date`, `Map`, `Set` and `BigInt` survive the round trip, `clear()` only touches your namespace, and `subscribe` fires for changes in this tab and in other tabs. For Blobs and large values, `createAsyncStore` offers the same API over IndexedDB.',
      ],
      download: [
        'Downloading a Blob takes an object URL, a temporary link, a click and a revoke, and each step has a browser quirk: Firefox ignores a link that is not in the document, Safari cancels the download when the URL is revoked too early, and a file name taken from user input can contain characters the file system refuses.',
        "frontstash/download does it in one line: `downloadJSON`, `downloadFile` and `downloadCSV` revoke at the right moment, attach the link and sanitize the name. `downloadZip` packs several files with the browser's own `CompressionStream`, and `saveStream` writes a large export straight to disk in Chromium and falls back to a normal download elsewhere.",
        '`copyToClipboard` uses the Clipboard API with the old `execCommand` fallback, never throws and tells you whether it worked. On the server every function is a no-op.',
      ],
    },
    demo: {
      csv: 'Try it: naive CSV against frontstash',
      xlsx: 'Try it: export the orders to XLSX',
      import: 'Try it: open a CSV file',
      storage: 'Try it: storage that survives',
      download: 'Try it: downloads and clipboard',
    },
    demoSoon: 'The interactive demo for this page is on its way.',
    useInCode: 'Use it in code',
    readme: 'Full reference in the README',
    noscript: 'The code example needs JavaScript; it is also in the README.',
    install: 'Install',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Press Ctrl+C to copy',
    repo: 'Source on GitHub',
    npm: 'npm',
    licence: 'MIT licence',
    privacy:
      'Everything runs in your browser: files you open and data you type never leave it. No analytics, no cookies.',
    moreFrom: 'More from nightlightmare',
    more: {
      llmmend: 'repair JSON and parse streams from any LLM provider (TypeScript and Python)',
      promisepilot:
        'retry, limiter, debounce, circuit breaker and fetch, AbortSignal-first, zero dependencies',
      russkit:
        'Russian requisites, amounts in words, plurals, phones and name declension (TypeScript and Python)',
    },
  },
  ru: {
    langName: 'Русский',
    skip: 'Перейти к содержимому',
    tagline:
      'Типизированное хранилище в браузере, CSV и XLSX, которые правильно открываются в Excel, скачивание файлов в одну строку',
    navLabel: 'Страницы',
    languageLabel: 'Язык',
    nav: {
      csv: 'Выгрузка CSV',
      xlsx: 'Выгрузка XLSX',
      import: 'Импорт CSV',
      storage: 'Хранилище',
      download: 'Скачивание',
    },
    title: {
      csv: 'Почему CSV открывается в одну колонку в Excel и как выгрузить его правильно',
      xlsx: 'Выгрузка XLSX из браузера без SheetJS',
      import: 'Импорт CSV из Excel и 1С в браузере: кодировка, разделитель, даты',
      storage: 'localStorage, который не роняет приложение: приватный режим, квота, миграции',
      download: 'Скачивание файлов из браузера: ZIP, большие файлы, буфер обмена',
    },
    h1: {
      csv: 'Почему CSV открывается в одну колонку в Excel и как выгрузить его правильно',
      xlsx: 'Выгрузка XLSX из браузера без SheetJS',
      import: 'Импорт CSV из Excel и 1С в браузере',
      storage: 'localStorage, который не роняет приложение',
      download: 'Скачивание файлов из браузера: ZIP, большие файлы, буфер обмена',
    },
    description: {
      csv: 'CSV, собранный через join(","), открывается в Excel в одну колонку или с кракозябрами. Почему так и как выгрузить CSV, который откроется правильно.',
      xlsx: 'Настоящий .xlsx прямо в браузере, с числами и датами, без SheetJS: компактный генератор, файлы которого одинаково открываются в Excel с любой локалью.',
      import:
        'Чтение CSV из Excel и 1С в браузере: определение windows-1251 или UTF-8 и разделителя ; или , и строки в виде объектов.',
      storage:
        'Типизированный localStorage с TTL, миграциями и синхронизацией вкладок, который переживает приватный режим, полную квоту и битые данные.',
      download:
        'Скачивание JSON и файлов в одну строку, ZIP из нескольких файлов, запись большого потока прямо на диск и копирование в буфер обмена.',
    },
    intro: {
      csv: [
        'Обычная выгрузка CSV выглядит как `rows.map((r) => r.join(",")).join("\\n")` с типом `text/csv`. В текстовом редакторе всё в порядке. Потом файл открывают двойным щелчком, и Excel показывает всё в колонке A, превращает кириллицу в кракозябры, разрезает комментарий с запятой на три колонки и выполняет ячейку, начинающуюся с `=`, как формулу.',
        'Excel угадывает. Без метки порядка байтов (BOM) он читает файл в системной кодировке (Windows-1251 в России, Windows-1252 в США и Германии), а не в UTF-8. Строки он делит по разделителю списков из региональных настроек: `,`, где десятичный разделитель точка, и `;`, где запятая, как в России и Германии. И он вычисляет всё, что похоже на формулу.',
        "frontstash пишет UTF-8 с BOM, выбирает `;` или `,` по локали так же, как Excel, пишет числа с подходящим десятичным разделителем, экранирует поля по RFC 4180 и ставит `'` перед текстом, который выполнился бы как формула; отрицательные числа при этом остаются числами.",
      ],
      xlsx: [
        'CSV не умеет сказать, что лежит в ячейке. `007` теряет нули, длинный номер заказа превращается в `1,23E+15`, а дата становится тем, что из неё сделает локаль читателя. Книга `.xlsx` хранит типы, поэтому открывается одинаково в Excel с любой локалью, и угадывать разделитель или кодировку не нужно.',
        'Обычно для этого в браузере берут SheetJS, а он большой, потому что ещё читает и оформляет все форматы таблиц. frontstash/xlsx только пишет данные: текстовые ячейки, которые никогда не станут формулами, числа, логические значения и настоящие даты в формате даты читателя, в ZIP, собранном встроенным в браузер `CompressionStream`.',
        'Ограничения Excel (1 048 576 строк, 16 384 колонки, 32 767 символов в ячейке) проверяются с ошибкой, а не молча обрезанным файлом.',
      ],
      import: [
        'Пользователи загружают то, что сохраняет их программа. Excel на русской Windows сохраняет CSV в Windows-1251 с `;`, 1С делает так же, а Excel для Mac и Google Таблицы сохраняют UTF-8 с `,`. Прочитайте такой файл как UTF-8, и вся кириллица превратится в знаки замены; разделите его по `,`, и каждая строка окажется одной ячейкой.',
        '`parseCSV` из frontstash принимает байты файла и сам разбирается: кодировку определяет по BOM, по строгому UTF-8 или по доле кириллических байтов (Windows-1251 или Windows-1252), а разделитель выбирает тот, что встречается одинаковое число раз в большинстве первых записей, поэтому десятичные запятые его не сбивают.',
        'Разбор снисходительный, как в Excel: лишние кавычки остаются текстом, ничего не обрезается и не преобразуется, и на содержимом он никогда не бросает исключений. Вы получаете строки в виде объектов с ключами из заголовка, а также найденные кодировку и разделитель, чтобы показать их пользователю.',
      ],
      storage: [
        '`localStorage.setItem` бросает исключение, когда квота заполнена, а также в некоторых приватных режимах и изолированных iframe; `JSON.parse` падает на значении, которое кто-то поправил руками; а переименованное поле в следующем релизе ломает всех, у кого сохранена старая форма. Каждый из этих случаев роняет приложение, которое работает с хранилищем напрямую.',
        '`createStore` из frontstash никогда не бросает исключений. Каждый ключ типизирован, `set` возвращает `false` и сообщает причину через `onError`, при полной квоте сначала удаляются просроченные записи, недоступное хранилище заменяется памятью, а данные, сохранённые старой версией, один раз проходят через вашу функцию `migrate`.',
        'У значений есть необязательный TTL (`30s`, `15m`, `2h`, `7d`), `Date`, `Map`, `Set` и `BigInt` сохраняются как есть, `clear()` трогает только ваше пространство имён, а `subscribe` срабатывает на изменения в этой и в других вкладках. Для Blob и больших значений `createAsyncStore` даёт тот же API поверх IndexedDB.',
      ],
      download: [
        'Чтобы скачать Blob, нужны object URL, временная ссылка, клик и отзыв URL, и на каждом шаге свой подвох браузера: Firefox игнорирует ссылку вне документа, Safari отменяет скачивание, если URL отозвать слишком рано, а имя файла из пользовательского ввода может содержать символы, которые файловая система не примет.',
        'frontstash/download делает это в одну строку: `downloadJSON`, `downloadFile` и `downloadCSV` отзывают URL в нужный момент, добавляют ссылку в документ и очищают имя файла. `downloadZip` упаковывает несколько файлов встроенным `CompressionStream`, а `saveStream` в Chromium пишет большую выгрузку прямо на диск, а в остальных браузерах скачивает её обычным способом.',
        '`copyToClipboard` использует Clipboard API с запасным вариантом через `execCommand`, никогда не бросает исключений и сообщает, получилось ли. На сервере все функции ничего не делают.',
      ],
    },
    demo: {
      csv: 'Попробуйте: наивный CSV против frontstash',
      xlsx: 'Попробуйте: выгрузите заказы в XLSX',
      import: 'Попробуйте: откройте CSV-файл',
      storage: 'Попробуйте: хранилище, которое выживает',
      download: 'Попробуйте: скачивание и буфер обмена',
    },
    demoSoon: 'Интерактивная демонстрация для этой страницы скоро появится.',
    useInCode: 'Как использовать в коде',
    readme: 'Полный справочник в README (на английском)',
    noscript: 'Для примера кода нужен JavaScript; он также есть в README.',
    install: 'Установка',
    copy: 'Копировать',
    copied: 'Скопировано',
    copyFailed: 'Нажмите Ctrl+C, чтобы скопировать',
    repo: 'Исходный код на GitHub',
    npm: 'npm',
    licence: 'Лицензия MIT',
    privacy:
      'Всё работает в вашем браузере: открытые файлы и введённые данные никуда не уходят. Без аналитики и без cookies.',
    moreFrom: 'Ещё от nightlightmare',
    more: {
      llmmend: 'починка JSON и разбор потоков от любого LLM-провайдера (TypeScript и Python)',
      promisepilot:
        'retry, лимитер, debounce, circuit breaker и fetch с AbortSignal, без зависимостей',
      russkit:
        'российские реквизиты, суммы прописью, согласование с числами, телефоны и склонение ФИО (TypeScript и Python)',
    },
  },
}
