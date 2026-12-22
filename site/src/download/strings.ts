// The downloads demo's text in English and Russian. Text in `backticks` is rendered as inline code.
// Lines that show code are the same in both languages.

export interface DownloadStrings {
  json: {
    title: string
    intro: string
    label: string
    result: string
    download: string
    done: (name: string) => string
  }
  zip: {
    title: string
    intro: string
    download: string
    working: string
    done: (name: string, entries: string) => string
    failed: (message: string) => string
  }
  stream: {
    title: string
    intro: string
    start: string
    abort: string
    picker: (supported: boolean) => string
    browsers: string
    progress: (mb: string) => string
    result: (result: string, mb: string) => string
    aborted: string
    failed: (message: string) => string
  }
  clipboard: {
    title: string
    intro: string
    copy: string
    copied: string
    failed: string
  }
  revoke: {
    title: string
    intro: string
    problems: string[]
    fix: string
  }
}

export const STRINGS: Record<'en' | 'ru', DownloadStrings> = {
  en: {
    json: {
      title: '1. JSON with a safe file name',
      intro:
        'File names typed by users contain characters Windows, macOS or Android refuse. `downloadJSON` passes the name through `sanitizeFilename`; type a name to see what it becomes.',
      label: 'File name',
      result: 'Saved as',
      download: 'Download JSON',
      done: (name) => `Downloaded the orders as \`${name}\`.`,
    },
    zip: {
      title: '2. Several files in one ZIP',
      intro:
        '`downloadZip` packs the orders as CSV, XLSX and JSON into one archive with the browser’s own `CompressionStream`. The JSON file has a Cyrillic name: entry names are stored as UTF-8, so the archive tools of Windows, macOS and Linux show it correctly.',
      download: 'Download ZIP',
      working: 'Packing…',
      done: (name, entries) => `Downloaded \`${name}\` with ${entries}.`,
      failed: (message) => `The archive failed: ${message}`,
    },
    stream: {
      title: '3. A large file without holding it in memory',
      intro:
        '`saveStream` writes `toCSVStream` over 500 000 generated rows (about 50 MB) as the rows are produced. The Stop button aborts it through an `AbortController`: the stream is cancelled and no file, not even a partial one, is saved.',
      start: 'Save ~50 MB CSV',
      abort: 'Stop',
      picker: (supported) =>
        supported
          ? 'This browser has `showSaveFilePicker`: it will ask where to save, and the file goes straight to disk.'
          : 'This browser has no `showSaveFilePicker`: the rows are collected in memory and downloaded as one file at the end.',
      browsers:
        "Chrome, Edge and Opera on desktop show a save dialog and write the file chunk by chunk. Firefox, Safari and mobile browsers have no such API, so `saveStream` falls back to an in-memory download (`fallback: 'memory'`), which is fine for tens of megabytes; pass `fallback: 'none'` to get `'unsupported'` instead and offer something else.",
      progress: (mb) => `Written: ${mb} MB…`,
      result: (result, mb) => `\`saveStream\` → \`'${result}'\` (${mb} MB).`,
      aborted: 'Stopped: the stream was cancelled and nothing was saved.',
      failed: (message) => `The export failed: ${message}`,
    },
    clipboard: {
      title: '4. Copy to the clipboard',
      intro:
        "`copyToClipboard` uses the Clipboard API and falls back to `execCommand('copy')` where it is missing or refused. It resolves `true` or `false` and never throws, so you can always tell the user what happened.",
      copy: 'Copy the orders as CSV',
      copied: 'Copied the orders as CSV: paste them into a spreadsheet or a text editor.',
      failed: 'The browser refused to copy. Select the text above and press Ctrl+C.',
    },
    revoke: {
      title: 'Why not the three-line snippet?',
      intro: 'The snippet everyone copies looks like this:',
      problems: [
        'The link is not in the document, and Firefox ignores clicks on detached links: nothing is downloaded.',
        'Revoking the URL right after `click()` cancels the download in Safari, which reads the Blob only after the click returns.',
        'Never revoking it leaks the Blob: its memory stays taken until the page is closed, which hurts with large exports in a long-lived single-page app.',
        'The file name goes to the file system as typed, so `report: Q1/2025?.json` loses its name or the download fails.',
      ],
      fix: 'frontstash attaches the link, clicks it, removes it and revokes the URL about a second later: late enough for every browser to start reading, early enough not to keep the memory.',
    },
  },
  ru: {
    json: {
      title: '1. JSON с безопасным именем файла',
      intro:
        'В именах файлов, которые вводят пользователи, бывают символы, которые не принимают Windows, macOS или Android. `downloadJSON` пропускает имя через `sanitizeFilename`; введите имя и посмотрите, во что оно превратится.',
      label: 'Имя файла',
      result: 'Будет сохранён как',
      download: 'Скачать JSON',
      done: (name) => `Заказы скачаны как \`${name}\`.`,
    },
    zip: {
      title: '2. Несколько файлов в одном ZIP',
      intro:
        '`downloadZip` упаковывает заказы в CSV, XLSX и JSON в один архив встроенным в браузер `CompressionStream`. У JSON-файла кириллическое имя: имена записей хранятся в UTF-8, поэтому архиваторы Windows, macOS и Linux показывают его правильно.',
      download: 'Скачать ZIP',
      working: 'Упаковываем…',
      done: (name, entries) => `Скачан \`${name}\`, внутри: ${entries}.`,
      failed: (message) => `Архив не собрался: ${message}`,
    },
    stream: {
      title: '3. Большой файл без хранения в памяти',
      intro:
        '`saveStream` записывает `toCSVStream` по 500 000 сгенерированных строк (около 50 МБ) по мере их создания. Кнопка «Остановить» прерывает запись через `AbortController`: поток отменяется, и никакой файл, даже частичный, не сохраняется.',
      start: 'Сохранить CSV на ~50 МБ',
      abort: 'Остановить',
      picker: (supported) =>
        supported
          ? 'В этом браузере есть `showSaveFilePicker`: он спросит, куда сохранить, и файл пойдёт прямо на диск.'
          : 'В этом браузере нет `showSaveFilePicker`: строки собираются в памяти и в конце скачиваются одним файлом.',
      browsers:
        "Chrome, Edge и Opera на компьютере показывают диалог сохранения и пишут файл по частям. В Firefox, Safari и мобильных браузерах такого API нет, поэтому `saveStream` скачивает файл из памяти (`fallback: 'memory'`), что нормально для десятков мегабайт; с `fallback: 'none'` вы получите `'unsupported'` и сможете предложить что-то другое.",
      progress: (mb) => `Записано: ${mb} МБ…`,
      result: (result, mb) => `\`saveStream\` → \`'${result}'\` (${mb} МБ).`,
      aborted: 'Остановлено: поток отменён, ничего не сохранено.',
      failed: (message) => `Выгрузка не удалась: ${message}`,
    },
    clipboard: {
      title: '4. Копирование в буфер обмена',
      intro:
        "`copyToClipboard` использует Clipboard API, а там, где его нет или он запрещён, — `execCommand('copy')`. Функция возвращает `true` или `false` и никогда не бросает исключений, так что пользователю всегда можно сказать, что произошло.",
      copy: 'Скопировать заказы как CSV',
      copied: 'Заказы скопированы как CSV: вставьте их в таблицу или текстовый редактор.',
      failed: 'Браузер не разрешил копирование. Выделите текст выше и нажмите Ctrl+C.',
    },
    revoke: {
      title: 'Почему не сниппет из трёх строк?',
      intro: 'Сниппет, который все копируют, выглядит так:',
      problems: [
        'Ссылки нет в документе, а Firefox игнорирует клики по таким ссылкам: ничего не скачивается.',
        'Если отозвать URL сразу после `click()`, Safari отменит скачивание: он читает Blob уже после того, как клик вернул управление.',
        'Если не отзывать его совсем, Blob утекает: память занята, пока страница открыта, а в долгоживущем SPA с большими выгрузками это заметно.',
        'Имя файла уходит в файловую систему как есть, поэтому `report: Q1/2025?.json` теряет имя или скачивание не удаётся.',
      ],
      fix: 'frontstash добавляет ссылку в документ, кликает, удаляет её и отзывает URL примерно через секунду: достаточно поздно, чтобы любой браузер начал чтение, и достаточно рано, чтобы не держать память.',
    },
  },
}
