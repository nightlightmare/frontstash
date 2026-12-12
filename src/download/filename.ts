// Characters Windows forbids in file names, plus C0 controls and DEL.
// oxlint-disable-next-line no-control-regex
const FORBIDDEN = /[<>:"/\\|?*\0-\x1f\x7f]/g
// Windows device names, also reserved when followed by an extension ("NUL.tar.gz").
const RESERVED = /^(con|prn|aux|nul|(com|lpt)[0-9\xb2\xb3\xb9])(\.|$)/i

/**
 * Makes `name` safe as a file name on Windows, macOS and Linux: replaces forbidden
 * characters, escapes reserved device names, trims trailing dots and spaces, normalizes
 * to NFC and limits the length (keeping the extension, never splitting a surrogate pair).
 * Returns `'download'` when nothing usable is left.
 */
export function sanitizeFilename(
  name: string,
  { replacement = '_', maxLength = 255 }: { replacement?: string; maxLength?: number } = {},
): string {
  let s = name.normalize('NFC').replace(FORBIDDEN, replacement.replace(FORBIDDEN, '')).trim()
  if (s.length > maxLength) {
    const dot = s.lastIndexOf('.')
    const ext = dot > 0 && s.length - dot < maxLength ? s.slice(dot) : ''
    s = s.slice(0, maxLength - ext.length).replace(/[\uD800-\uDBFF]$/, '') + ext
  }
  s = s.replace(/[. ]+$/, '')
  return !s ? 'download' : RESERVED.test(s) ? `_${s}` : s
}
