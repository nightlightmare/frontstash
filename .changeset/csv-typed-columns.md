---
'frontstash': minor
---

CSV typed columns: `Column.type` (`'number'`, `'date'`, `'datetime'`) with the new `dateFormat` (`'iso'` or `'locale'`) and `timeZone` options in `toCSV`, `toCSVStream` and `downloadCSV`. Numeric strings in `'number'` columns become real numbers with the locale's decimal separator; dates become `YYYY-MM-DD[ HH:mm:ss]` wall time that Excel and LibreOffice read as dates. Untyped `Date` cells are unchanged.
