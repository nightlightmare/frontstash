// The Import page's demo (docs/design/promo.md Q15, Q20): a file input with a drop zone, two
// generated sample files and the parsed result. site/src/import.ts reads its strings from the
// `import-strings` block.
import { escape, jsonBlock, rich } from '../html.mjs'

const README_IMPORT = 'import-csv-from-excel-and-1c'
const README_PARSE = 'frontstashcsv'

export const STRINGS = {
  en: {
    fileLabel: 'Open a CSV file',
    fileHint: 'Or drop a file on this box. Up to 20 MB; it never leaves your browser.',
    samplesHeading: 'No file at hand? Use a sample',
    samplesIntro:
      'Both are made up and generated in this page. Download one to open it in Excel or a text editor, or feed it straight into the parser.',
    sample1c: 'Download a 1C file (Windows-1251, ;)',
    try1c: 'Try the 1C file here',
    sampleExcel: 'Download an Excel file (UTF-8 with BOM, ,)',
    tryExcel: 'Try the Excel file here',
    resultHeading: 'Result',
    client: {
      file: 'File: {name}',
      encoding: 'Encoding: {encoding}',
      delimiter: 'Delimiter: {delimiter}',
      rows: 'Rows: {count} (without the header)',
      caption: 'The first {shown} rows of {name}',
      more: '{count} more rows are not shown.',
      empty: 'The file has no rows below the header.',
      tooLarge:
        '{name} is {size} MB. This demo opens files up to 20 MB, because parseCSV reads the whole file at once; nothing was read.',
      failed: 'Could not read {name}: {message}',
      delimiters: { ',': ', (comma)', ';': '; (semicolon)', '\t': 'tab', '|': '| (vertical bar)' },
    },
    whyHeading: 'Why 1C and old Excel files arrive in Windows-1251 with ;',
    why: [
      'Windows keeps a legacy "ANSI" code page for programs that do not speak Unicode: Windows-1251 on a Russian system, Windows-1252 in Western Europe and the US. 1C and Excel up to 2016 save "CSV" in that code page, without a BOM, so the same bytes mean different letters on another machine.',
      'They also separate cells with the list separator of the region settings, and wherever the decimal separator is a comma (Russia, Germany, most of Europe) that separator is `;`. A file from a Russian accountant is therefore Windows-1251 with `;` and decimal commas, while one from Excel for Mac or Google Sheets is UTF-8 with `,`.',
    ],
    detectHeading: 'How detection works',
    detect: [
      'A BOM decides the encoding. Without one, the bytes are tried as strict UTF-8; if they are not valid UTF-8, Windows-1251 is chosen when most letter bytes are in its Cyrillic range, Windows-1252 otherwise.',
      'For the delimiter, `,`, `;`, tab and `|` are counted outside quotes on each of the first 10 records. The one with the same non-zero count on the most records wins, so `1234,50` inside a `;` file does not fool it. Details: [Import CSV from Excel and 1C]({readme}) and the [parseCSV reference]({reference}).',
    ],
    privacyHeading: 'Your file stays here',
    privacy:
      'The file is read with `file.arrayBuffer()` and parsed by JavaScript in this tab. It is not uploaded anywhere: the page has no server and its Content-Security-Policy allows no requests to other sites.',
  },
  ru: {
    fileLabel: 'Откройте CSV-файл',
    fileHint: 'Или перетащите файл в эту рамку. До 20 МБ; файл не покидает ваш браузер.',
    samplesHeading: 'Нет файла под рукой? Возьмите пример',
    samplesIntro:
      'Оба выдуманы и созданы прямо на этой странице. Скачайте пример, чтобы открыть его в Excel или текстовом редакторе, или сразу передайте его парсеру.',
    sample1c: 'Скачать файл из 1С (Windows-1251, ;)',
    try1c: 'Разобрать файл из 1С здесь',
    sampleExcel: 'Скачать файл из Excel (UTF-8 с BOM, ,)',
    tryExcel: 'Разобрать файл из Excel здесь',
    resultHeading: 'Результат',
    client: {
      file: 'Файл: {name}',
      encoding: 'Кодировка: {encoding}',
      delimiter: 'Разделитель: {delimiter}',
      rows: 'Строк: {count} (без заголовка)',
      caption: 'Первые строки файла {name} ({shown})',
      more: 'Ещё строк не показано: {count}.',
      empty: 'Под заголовком в файле нет строк.',
      tooLarge:
        'Размер {name} — {size} МБ. Демо открывает файлы до 20 МБ, потому что parseCSV читает файл целиком; файл не прочитан.',
      failed: 'Не удалось прочитать {name}: {message}',
      delimiters: {
        ',': ', (запятая)',
        ';': '; (точка с запятой)',
        '\t': 'табуляция',
        '|': '| (вертикальная черта)',
      },
    },
    whyHeading: 'Почему файлы из 1С и старого Excel приходят в Windows-1251 и с ;',
    why: [
      'Windows хранит устаревшую кодовую страницу ANSI для программ, которые не работают с Юникодом: Windows-1251 в русской системе, Windows-1252 в Западной Европе и США. 1С и Excel до 2016 года сохраняют «CSV» в этой кодировке и без BOM, поэтому на другом компьютере те же байты означают другие буквы.',
      'Ячейки они разделяют разделителем элементов списка из региональных настроек, а везде, где десятичный разделитель — запятая (Россия, Германия, большая часть Европы), это `;`. Поэтому файл от бухгалтера — это Windows-1251 с `;` и десятичными запятыми, а файл из Excel для Mac или Google Таблиц — UTF-8 с `,`.',
    ],
    detectHeading: 'Как работает определение',
    detect: [
      'Кодировку решает BOM. Без него байты проверяются как строгий UTF-8; если это не UTF-8, выбирается Windows-1251, когда большинство байтов букв попадает в её кириллический диапазон, иначе Windows-1252.',
      'Для разделителя `,`, `;`, табуляция и `|` считаются вне кавычек в каждой из первых 10 записей. Побеждает тот, у кого одинаковое ненулевое число в наибольшем числе записей, поэтому `1234,50` внутри файла с `;` его не сбивает. Подробности: [Import CSV from Excel and 1C]({readme}) и [справочник parseCSV]({reference}) (на английском).',
    ],
    privacyHeading: 'Ваш файл остаётся здесь',
    privacy:
      'Файл читается через `file.arrayBuffer()` и разбирается JavaScript в этой вкладке. Он никуда не загружается: у страницы нет сервера, а её Content-Security-Policy запрещает запросы к другим сайтам.',
  },
}

/** The demo section's content and the sections after it. */
export function importDemo(lang, ctx) {
  const t = STRINGS[lang]
  const links = { readme: `${ctx.repo}#${README_IMPORT}`, reference: `${ctx.repo}#${README_PARSE}` }
  const para = (text) => rich(text.replace(/\{(\w+)\}/g, (m, name) => links[name] ?? m))
  const demo = `
        <div class="dropzone" id="dropzone">
          <p><label for="csv-file">${escape(t.fileLabel)}</label></p>
          <input type="file" id="csv-file" accept=".csv,.txt,text/csv" aria-describedby="file-hint" />
          <p class="note" id="file-hint">${escape(t.fileHint)}</p>
        </div>
        <h3>${escape(t.samplesHeading)}</h3>
        <p>${escape(t.samplesIntro)}</p>
        <p class="controls">
          <button type="button" id="sample-1c">${escape(t.sample1c)}</button>
          <button type="button" id="try-1c">${escape(t.try1c)}</button>
        </p>
        <p class="controls">
          <button type="button" id="sample-excel">${escape(t.sampleExcel)}</button>
          <button type="button" id="try-excel">${escape(t.tryExcel)}</button>
        </p>
        <h3 id="result-heading">${escape(t.resultHeading)}</h3>
        <div id="result" aria-live="polite" aria-labelledby="result-heading"></div>
        ${jsonBlock('import-strings', t.client)}`
  const after = `
      <section aria-labelledby="why-heading">
        <h2 id="why-heading">${escape(t.whyHeading)}</h2>
        ${t.why.map((p) => `<p>${para(p)}</p>`).join('\n        ')}
        <h3>${escape(t.detectHeading)}</h3>
        ${t.detect.map((p) => `<p>${para(p)}</p>`).join('\n        ')}
        <h3>${escape(t.privacyHeading)}</h3>
        <p>${para(t.privacy)}</p>
      </section>`
  return { demo, after }
}
