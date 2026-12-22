// The XLSX page's demo (docs/design/promo.md Q13): the orders table through `downloadXLSX`, a
// sheet-name input with the sanitized name, and the `{ toXLSX }` budget next to the file's size.
// The budget comes from package.json at build time (`ctx.sizes.toXLSX`, see pages.mjs), so the
// page cannot drift from what `pnpm size` enforces.
import { escape, inline, jsonBlock, rich } from '../html.mjs'

const ADR22 = 'docs/adr/0022-xlsx-subpath-and-zip-writer.md'

export const STRINGS = {
  en: {
    ordersHeading: 'The orders',
    ordersCaption: 'Orders to export (made-up data, the same as on the CSV page)',
    callIntro: 'The call, with typed columns:',
    sheetLabel: 'Sheet name',
    sheetHint:
      'Excel allows 31 characters and none of `[ ] : * ? / \\`; frontstash replaces them with `_` and cuts the rest.',
    sheetUsed: 'Sheet name in the file:',
    download: 'Download orders.xlsx',
    sizeHeading: 'How big is it?',
    sizeBudget:
      '`toXLSX` adds at most **{size}** (minified and gzipped) to your bundle: the budget `pnpm size` enforces in CI.',
    client: {
      fileSize: 'The generated orders.xlsx: {bytes} bytes.',
    },
    supportsHeading: 'What the export supports',
    supports: [
      "Data and basic types: text, numbers, booleans and dates (`date` and `datetime` columns, or any `Date`), shown in the date format of the reader's Excel. Text is always written as text, so `=HYPERLINK(…)` above stays a string and no injection guard is needed.",
      'One sheet, a header row and your columns. No styles, column widths, formulas, merged cells or charts: when you need those, you need a full spreadsheet library.',
    ],
    subpathHeading: 'Why a separate subpath',
    subpath:
      'XLSX is a ZIP of XML files, which costs bytes most apps never use. It lives in `frontstash/xlsx` and is not re-exported from `frontstash`, so importing the CSV or storage helpers never pulls it in. See [ADR 22]({adr}).',
    openHeading: 'Open the file',
    open: [
      'Download the file with the button above.',
      'Double-click `orders.xlsx`, or open it in Excel (Windows or Mac), LibreOffice Calc, Numbers or Google Sheets. There is no encoding or delimiter to choose.',
      "Check the Total column: numbers aligned to the right; the Date column: dates in your region's format; the Note column: the `=HYPERLINK(…)` text as written, not a link.",
    ],
  },
  ru: {
    ordersHeading: 'Заказы',
    ordersCaption: 'Заказы для выгрузки (выдуманные данные, те же, что на странице CSV)',
    callIntro: 'Вызов с типизированными столбцами:',
    sheetLabel: 'Имя листа',
    sheetHint:
      'Excel допускает 31 символ и ни одного из `[ ] : * ? / \\`; frontstash заменяет их на `_` и обрезает лишнее.',
    sheetUsed: 'Имя листа в файле:',
    download: 'Скачать orders.xlsx',
    sizeHeading: 'Сколько это весит?',
    sizeBudget:
      '`toXLSX` добавляет к бандлу не больше **{size}** (после минификации и gzip): этот бюджет проверяет `pnpm size` в CI.',
    client: {
      fileSize: 'Сгенерированный orders.xlsx: {bytes} байт.',
    },
    supportsHeading: 'Что умеет выгрузка',
    supports: [
      'Данные и основные типы: текст, числа, логические значения и даты (столбцы `date` и `datetime` или любой `Date`) в формате даты Excel читателя. Текст всегда пишется как текст, поэтому `=HYPERLINK(…)` выше остаётся строкой и защита от формул не нужна.',
      'Один лист, строка заголовков и ваши столбцы. Без стилей, ширины столбцов, формул, объединённых ячеек и диаграмм: если они нужны, нужна полноценная библиотека для таблиц.',
    ],
    subpathHeading: 'Почему отдельный подпуть',
    subpath:
      'XLSX — это ZIP из XML-файлов, а это байты, которые большинству приложений не нужны. Он живёт в `frontstash/xlsx` и не реэкспортируется из `frontstash`, поэтому импорт CSV или хранилища его никогда не подтягивает. См. [ADR 22]({adr}).',
    openHeading: 'Откройте файл',
    open: [
      'Скачайте файл кнопкой выше.',
      'Дважды щёлкните `orders.xlsx` или откройте его в Excel (Windows или Mac), LibreOffice Calc, Numbers или Google Таблицах. Кодировку и разделитель выбирать не нужно.',
      'Проверьте столбец Total: числа выровнены вправо; столбец Date: даты в формате вашего региона; столбец Note: текст `=HYPERLINK(…)` как есть, а не ссылка.',
    ],
  },
}

/** `rich` with `{name}` placeholders and `**bold**`. */
const para = (text, values) =>
  rich(text.replace(/\{(\w+)\}/g, (m, name) => values[name] ?? m)).replace(
    /\*\*([^*]+)\*\*/g,
    '<strong>$1</strong>',
  )

/**
 * The demo section's content and the sections after it. `ctx.sizes.toXLSX` is the size-limit
 * budget of `{ toXLSX }` (e.g. `2.75 kB`).
 */
export function xlsxDemo(lang, ctx) {
  const t = STRINGS[lang]
  const values = { adr: `${ctx.repo}/blob/main/${ADR22}`, size: escape(ctx.sizes.toXLSX) }
  const demo = `
        <h3>${escape(t.ordersHeading)}</h3>
        <div class="table-wrap" id="orders" data-caption="${escape(t.ordersCaption)}"></div>
        <p>${escape(t.callIntro)}</p>
        <pre><code id="xlsx-code" lang="en"></code></pre>
        <p class="controls">
          <label for="sheet-name">${escape(t.sheetLabel)}</label>
          <input id="sheet-name" type="text" value="Orders 03/2025" maxlength="100" aria-describedby="sheet-hint" />
        </p>
        <p class="note" id="sheet-hint">${inline(t.sheetHint)}</p>
        <p>${escape(t.sheetUsed)} <output id="sheet-used" for="sheet-name"></output></p>
        <p class="controls">
          <button type="button" id="download-xlsx">${escape(t.download)}</button>
        </p>
        <h3>${escape(t.sizeHeading)}</h3>
        <p id="bundle-size">${para(t.sizeBudget, values)}</p>
        <p id="file-size" aria-live="polite"></p>
        ${jsonBlock('xlsx-strings', t.client)}`
  const after = `
      <section aria-labelledby="supports-heading">
        <h2 id="supports-heading">${escape(t.supportsHeading)}</h2>
        ${t.supports.map((p) => `<p>${para(p, values)}</p>`).join('\n        ')}
        <h3>${escape(t.subpathHeading)}</h3>
        <p>${para(t.subpath, values)}</p>
      </section>
      <section aria-labelledby="open-heading">
        <h2 id="open-heading">${escape(t.openHeading)}</h2>
        <ol>${t.open.map((item) => `\n          <li>${inline(item)}</li>`).join('')}
        </ol>
      </section>`
  return { demo, after }
}
