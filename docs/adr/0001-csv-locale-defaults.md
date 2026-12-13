# 1. CSV locale defaults: `delimiter` and `decimalSeparator` default to `'auto'`

Date: 2026-12-12 · Status: accepted

## Context

`docs/spec.md` §4.2 lists `delimiter: 'auto'` and `decimalSeparator: 'auto'` but does not state the
defaults. The README promise ("picks `;` or `,` automatically based on the user's locale, like Excel
does") only holds if `'auto'` is the default. A Russian or German Excel reads `1.5` as text or a
date, so the delimiter alone is not enough: numbers must use the locale's decimal separator too.

## Decision

- `delimiter` defaults to `'auto'`: `;` when the locale's decimal separator is `,`, otherwise `,`.
  The separator comes from `Intl.NumberFormat(locale).formatToParts(1.5)`; no locale tables.
- `decimalSeparator` defaults to `'auto'` (follows `locale`). Only `number` cells are affected;
  they are written as `String(n)` with the `.` replaced, with no digit grouping.
- `locale` defaults to `navigator.language`, then `'en'`. It is read lazily at call time, so the
  module stays SSR-safe. An invalid locale tag falls back to `.` instead of throwing.
- `escapeCsvCell` has no `locale` option (spec signature): its `'auto'` delimiter uses the default
  locale and numbers keep `.`.

## Consequences

Output depends on the user's locale unless `delimiter`/`decimalSeparator`/`locale` are set.
Machine consumers that need stable output should pass `locale: 'en-US'` or explicit options.
