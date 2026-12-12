# 4. `sanitizeFilename` rules

Date: 2026-12-12 · Status: accepted

## Context

The spec asks for handling of Windows-forbidden characters, reserved names, length and unicode,
without exact rules.

## Decision

In order:

1. Normalize to NFC (macOS produces NFD; mixed forms look identical but compare differently).
2. Replace `< > : " / \ | ? *`, C0 controls (`\x00`–`\x1F`) and DEL with `replacement`
   (default `_`). Forbidden characters inside `replacement` itself are removed.
3. Trim surrounding whitespace.
4. If longer than `maxLength` (default 255, counted in UTF-16 code units like `String#length`),
   cut the base name and keep the extension (the part from the last `.`, if it is not the first
   character and fits). The cut never leaves half of a surrogate pair.
5. Remove trailing dots and spaces (Windows drops them silently).
6. Prefix `_` to Windows device names (`CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `LPT0`–`LPT9`,
   and the superscript `COM¹²³`/`LPT¹²³` forms), case-insensitive, also with an extension
   (`NUL.tar.gz`). The prefix is always `_`, even with `replacement: ''`, so the result is never
   reserved.
7. If nothing is left (`''`, `.`, `..`, only forbidden characters), return `'download'`.

Leading dots are kept (`.env` is a valid name). The length is not measured in bytes: browsers apply
their own final limits, and code units keep the function small.
