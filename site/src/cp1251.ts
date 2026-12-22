// Windows-1251 bytes for the Import page's 1C-style sample (docs/design/promo.md Q15): the 66
// Cyrillic letters (А–я, Ё, ё), № and ASCII. Only for the samples: frontstash itself never writes
// Windows-1251 (it reads it, see parseCSV).

/** The Windows-1251 byte of a character, or `undefined` when the samples do not need it. */
export function cp1251Byte(char: string): number | undefined {
  const code = char.codePointAt(0)!
  if (char.length !== 1) return undefined
  if (code < 0x80) return code
  // А (U+0410) … я (U+044F) are 0xC0 … 0xFF in order.
  if (code >= 0x410 && code <= 0x44f) return code - 0x410 + 0xc0
  return { Ё: 0xa8, ё: 0xb8, '№': 0xb9 }[char]
}

/** Encodes `text` as Windows-1251; throws on a character outside the map. */
export function encodeCp1251(text: string): Uint8Array {
  const chars = [...text]
  const bytes = new Uint8Array(chars.length)
  chars.forEach((char, i) => {
    const byte = cp1251Byte(char)
    if (byte === undefined) throw new RangeError(`cp1251: no byte for ${JSON.stringify(char)}`)
    bytes[i] = byte
  })
  return bytes
}
