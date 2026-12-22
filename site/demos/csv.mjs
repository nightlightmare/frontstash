// The CSV page's demo (docs/design/promo.md Q9–Q12): the orders table, the naive exporter, both
// downloads, the locale select and "What Excel will roughly show". The static part is rendered
// here; site/src/csv.ts fills the tables and reads its strings from the `csv-strings` block.
import { escape, inline, jsonBlock, rich } from '../html.mjs'

export const OWASP = 'https://owasp.org/www-community/attacks/CSV_Injection'
const ADR14 = 'docs/adr/0014-excel-compatibility-check.md'

/** The locale select's options, as `[value, label]`. */
const LOCALE_NAMES = {
  en: { 'en-US': 'English (US)', 'de-DE': 'German (Germany)', 'ru-RU': 'Russian (Russia)' },
  ru: { 'en-US': 'английский (США)', 'de-DE': 'немецкий (Германия)', 'ru-RU': 'русский (Россия)' },
}

export const STRINGS = {
  en: {
    ordersHeading: 'The orders',
    ordersCaption: 'Orders to export (made-up data)',
    naiveHeading: 'The naive exporter',
    naiveIntro: 'The code being compared, as most apps write it:',
    frontstashIntro: 'And the frontstash call:',
    localeLabel: 'Excel region (locale)',
    localeHint:
      'Drives the frontstash export and the preview below. Pick the region of the Windows that will open the file.',
    downloadNaive: 'Download naive CSV',
    downloadFrontstash: 'Download with frontstash',
    previewHeading: 'What Excel will roughly show',
    previewNote:
      "An approximation computed in this page with `parseCSV`: the bytes of each file read the way Excel for Windows reads a double-clicked CSV in the chosen region (no BOM means the ANSI code page; cells are split on the region's list separator). The real check is a [LibreOffice job in CI]({adr}).",
    client: {
      naiveTitle: 'Naive CSV (orders-naive.csv)',
      frontstashTitle: 'frontstash (orders-frontstash.csv)',
      reading: 'Read as {encoding}, split on {delimiter}.',
      comma: 'comma',
      semicolon: 'semicolon',
      gridCaption: '{title} in Excel, {locale}',
      shapeOk: 'Shape: {rows} rows and {columns} columns, like the table.',
      shapeBad:
        'Shape: {rows} rows and {columns} columns; the table has {wantRows} rows and {wantColumns} columns.',
      textOk: 'Names: shown as written.',
      textBad: 'Names: garbled (mojibake).',
      formulasNone: 'Formulas: none, every cell is shown as text or a number.',
      formulas: 'Formulas: {count} cell runs as a formula.',
      formula: 'runs as a formula',
      row: 'Row',
    },
    openHeading: 'Open both files in Excel',
    windowsHeading: 'Excel for Windows',
    windows: [
      'Download both files with the buttons above.',
      'Double-click `orders-naive.csv`. Excel reads it in the ANSI code page and splits it on the list separator, so Cyrillic and umlauts are garbled, and with a `;` separator every row lands in column A.',
      'Double-click `orders-frontstash.csv`. The BOM tells Excel it is UTF-8; the columns are right when the region chosen above matches your Windows region.',
      'To choose the encoding and delimiter yourself: Data → From Text/CSV, pick the file, set File Origin to "65001: Unicode (UTF-8)" and the Delimiter, then Load.',
    ],
    separatorNote:
      "Excel for Windows takes the list separator from Windows: Control Panel → Region → Additional settings → List separator. It is `;` wherever the decimal separator is a comma (Germany, Russia and most of Europe), which is why `delimiter: 'auto'` follows the locale.",
    macHeading: 'Excel for Mac',
    mac: [
      'Download both files with the buttons above.',
      'Open `orders-naive.csv` (double-click, or File → Open). Without a BOM, Excel for Mac does not read it as UTF-8, so Cyrillic and umlauts are garbled.',
      'Open `orders-frontstash.csv`. The BOM makes it UTF-8; the delimiter follows the number format of your macOS region (System Settings → General → Language & Region).',
      'To choose them yourself: File → Import → CSV file, choose Delimited, set File origin to "Unicode (UTF-8)", then the delimiter.',
    ],
    whyHeading: 'Why the naive file breaks',
    why: [
      '**The BOM.** Three bytes, `EF BB BF`, at the start of the file say "this is UTF-8". Without them Excel for Windows reads the bytes in the system\'s ANSI code page: Windows-1252 in the US and Germany, Windows-1251 on a Russian Windows. UTF-8 «Петров» then reads as «РџРµС‚СЂРѕРІ» and «Müller» as «MÃ¼ller». frontstash writes the BOM by default.',
      "**The delimiter.** Excel splits a double-clicked file on the region's list separator, not on whatever the file uses. A comma-separated file opens in one column in Germany or Russia, and a comma inside a value (the note above) shifts every column after it unless the value is quoted. frontstash picks `;` or `,` from the locale, writes numbers with the matching decimal separator and quotes values per RFC 4180, line breaks included.",
      "**Formula injection.** Excel runs any cell that starts with `=`, `+`, `-` or `@`. The `=HYPERLINK(…)` note above becomes a link to any site, and other formulas can read or send data: [OWASP calls this CSV injection]({owasp}). frontstash puts `'` before such text cells, so they stay text, while numbers like `-20` stay numbers.",
      '**Windows-1251.** A Russian Windows guesses Windows-1251, and Excel and 1C there save CSV in it. frontstash does not write Windows-1251: UTF-8 with a BOM opens correctly in every Excel since 2007. It reads such files, though: see [CSV import]({importPage}).',
    ],
  },
  ru: {
    ordersHeading: 'Заказы',
    ordersCaption: 'Заказы для выгрузки (выдуманные данные)',
    naiveHeading: 'Наивная выгрузка',
    naiveIntro: 'Код, с которым сравниваем, — так его пишет большинство приложений:',
    frontstashIntro: 'И вызов frontstash:',
    localeLabel: 'Регион Excel (локаль)',
    localeHint:
      'Влияет на выгрузку frontstash и на предпросмотр ниже. Выберите регион Windows, в которой файл будут открывать.',
    downloadNaive: 'Скачать наивный CSV',
    downloadFrontstash: 'Скачать через frontstash',
    previewHeading: 'Что примерно покажет Excel',
    previewNote:
      'Приближение, посчитанное на этой странице через `parseCSV`: байты каждого файла читаются так, как Excel для Windows читает CSV по двойному щелчку в выбранном регионе (без BOM — кодовая страница ANSI, ячейки делятся по разделителю элементов списка региона). Настоящая проверка — [задача LibreOffice в CI]({adr}).',
    client: {
      naiveTitle: 'Наивный CSV (orders-naive.csv)',
      frontstashTitle: 'frontstash (orders-frontstash.csv)',
      reading: 'Прочитан как {encoding}, разделён по символу «{delimiter}».',
      comma: 'запятая',
      semicolon: 'точка с запятой',
      gridCaption: '{title} в Excel, {locale}',
      shapeOk: 'Форма: {rows} строки и {columns} столбцов, как в таблице.',
      shapeBad:
        'Форма: строк — {rows}, столбцов — {columns}; в таблице строк — {wantRows}, столбцов — {wantColumns}.',
      textOk: 'Имена: показаны как написаны.',
      textBad: 'Имена: искажены («кракозябры»).',
      formulasNone: 'Формулы: нет, каждая ячейка показана как текст или число.',
      formulas: 'Формулы: ячеек, которые выполнятся как формула, — {count}.',
      formula: 'выполнится как формула',
      row: 'Строка',
    },
    openHeading: 'Откройте оба файла в Excel',
    windowsHeading: 'Excel для Windows',
    windows: [
      'Скачайте оба файла кнопками выше.',
      'Дважды щёлкните `orders-naive.csv`. Excel читает его в кодовой странице ANSI и делит по разделителю элементов списка: кириллица и умляуты искажаются, а с разделителем `;` вся строка попадает в столбец A.',
      'Дважды щёлкните `orders-frontstash.csv`. BOM сообщает Excel, что это UTF-8; столбцы на месте, если выбранный выше регион совпадает с регионом вашей Windows.',
      'Чтобы выбрать кодировку и разделитель самому: Данные → Из текстового/CSV-файла, выберите файл, укажите «Источник файла» «65001: Юникод (UTF-8)» и «Разделитель», затем «Загрузить».',
    ],
    separatorNote:
      "Excel для Windows берёт разделитель элементов списка из Windows: Панель управления → Региональные стандарты → Дополнительные параметры → Разделитель элементов списка. Там `;` везде, где десятичный разделитель — запятая (Россия, Германия и большая часть Европы), поэтому `delimiter: 'auto'` следует за локалью.",
    macHeading: 'Excel для Mac',
    mac: [
      'Скачайте оба файла кнопками выше.',
      'Откройте `orders-naive.csv` (двойным щелчком или Файл → Открыть). Без BOM Excel для Mac не читает файл как UTF-8, и кириллица с умляутами искажаются.',
      'Откройте `orders-frontstash.csv`. BOM делает его UTF-8; разделитель следует за числовым форматом региона macOS (Системные настройки → Основные → Язык и регион).',
      'Чтобы выбрать их самому: Файл → Импорт → CSV-файл, выберите «С разделителями», укажите «Источник файла» «Юникод (UTF-8)», затем разделитель.',
    ],
    whyHeading: 'Почему наивный файл ломается',
    why: [
      '**BOM.** Три байта `EF BB BF` в начале файла говорят: «это UTF-8». Без них Excel для Windows читает байты в кодовой странице ANSI системы: Windows-1252 в США и Германии, Windows-1251 в русской Windows. Тогда «Петров» в UTF-8 читается как «РџРµС‚СЂРѕРІ», а «Müller» — как «MÃ¼ller». frontstash пишет BOM по умолчанию.',
      '**Разделитель.** Файл, открытый двойным щелчком, Excel делит по разделителю элементов списка региона, а не по тому, что в файле. Файл с запятыми открывается в один столбец в России или Германии, а запятая внутри значения (заметка выше) сдвигает все следующие столбцы, если значение не в кавычках. frontstash выбирает `;` или `,` по локали, пишет числа с подходящим десятичным разделителем и берёт значения в кавычки по RFC 4180, включая переводы строк.',
      "**Внедрение формул.** Excel выполняет любую ячейку, которая начинается с `=`, `+`, `-` или `@`. Заметка `=HYPERLINK(…)` выше становится ссылкой на любой сайт, а другие формулы могут читать или отправлять данные: [OWASP называет это CSV injection]({owasp}). frontstash ставит `'` перед такими текстовыми ячейками, и они остаются текстом, а числа вроде `-20` остаются числами.",
      '**Windows-1251.** Русская Windows угадывает Windows-1251, и Excel и 1С в ней сохраняют CSV именно так. frontstash не пишет Windows-1251: UTF-8 с BOM правильно открывается в любом Excel начиная с 2007. Зато такие файлы он читает: см. [Импорт CSV]({importPage}).',
    ],
  },
}

/** `rich`, plus `**bold**` at the start of a paragraph. */
const para = (text, links) =>
  rich(text.replace(/\{(\w+)\}/g, (m, name) => links[name] ?? m)).replace(
    /^\*\*([^*]+)\*\*/,
    '<strong>$1</strong>',
  )

/**
 * The demo section's content and the sections after it. `ctx.href(id)` is a page's URL on the
 * site, `ctx.repo` the repository URL.
 */
export function csvDemo(lang, ctx) {
  const t = STRINGS[lang]
  const links = {
    adr: `${ctx.repo}/blob/main/${ADR14}`,
    owasp: OWASP,
    importPage: ctx.href('import'),
  }
  const defaultLocale = lang === 'ru' ? 'ru-RU' : 'en-US'
  const options = Object.entries(LOCALE_NAMES[lang])
    .map(
      ([value, label]) =>
        `<option value="${value}"${value === defaultLocale ? ' selected' : ''}>${escape(label)} — ${value}</option>`,
    )
    .join('')
  const list = (items) =>
    items.map((item) => `\n          <li>${para(item, links)}</li>`).join('') + '\n        '
  const demo = `
        <h3>${escape(t.ordersHeading)}</h3>
        <div class="table-wrap" id="orders" data-caption="${escape(t.ordersCaption)}"></div>
        <h3>${escape(t.naiveHeading)}</h3>
        <p>${escape(t.naiveIntro)}</p>
        <pre><code id="naive-code" lang="en"></code></pre>
        <p>${escape(t.frontstashIntro)}</p>
        <pre><code id="frontstash-code" lang="en"></code></pre>
        <p class="controls">
          <label for="locale">${escape(t.localeLabel)}</label>
          <select id="locale" aria-describedby="locale-hint">${options}</select>
        </p>
        <p class="note" id="locale-hint">${escape(t.localeHint)}</p>
        <p class="controls">
          <button type="button" id="download-naive">${escape(t.downloadNaive)}</button>
          <button type="button" id="download-frontstash">${escape(t.downloadFrontstash)}</button>
        </p>
        <h3 id="preview-heading">${escape(t.previewHeading)}</h3>
        <p class="note">${para(t.previewNote, links)}</p>
        <div id="preview" aria-live="polite" aria-labelledby="preview-heading"></div>
        ${jsonBlock('csv-strings', t.client)}`
  const after = `
      <section aria-labelledby="open-heading">
        <h2 id="open-heading">${escape(t.openHeading)}</h2>
        <h3>${escape(t.windowsHeading)}</h3>
        <ol>${list(t.windows)}</ol>
        <p>${inline(t.separatorNote)}</p>
        <h3>${escape(t.macHeading)}</h3>
        <ol>${list(t.mac)}</ol>
      </section>
      <section aria-labelledby="why-heading">
        <h2 id="why-heading">${escape(t.whyHeading)}</h2>
        ${t.why.map((p) => `<p>${para(p, links)}</p>`).join('\n        ')}
      </section>`
  return { demo, after }
}
