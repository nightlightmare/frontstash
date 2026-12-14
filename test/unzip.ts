/// <reference types="node" />
// Test-side ZIP reader: walks the central directory, checks each local header against it and
// inflates deflated data with Node's zlib. Independent of src/shared/zip.ts on purpose.
import { crc32, inflateRawSync } from 'node:zlib'

export interface UnzippedEntry {
  name: string
  data: Buffer
  method: number
  flags: number
  dosTime: number
  crc: number
  compressedSize: number
}

export async function unzip(zip: Blob): Promise<UnzippedEntry[]> {
  const buf = Buffer.from(await zip.arrayBuffer())
  const end = buf.length - 22
  if (buf.readUInt32LE(end) !== 0x06054b50) throw new Error('no end record')
  const count = buf.readUInt16LE(end + 10)
  if (buf.readUInt16LE(end + 8) !== count) throw new Error('entry counts differ')
  const dirSize = buf.readUInt32LE(end + 12)
  let p = buf.readUInt32LE(end + 16)
  if (p + dirSize !== end) throw new Error('central directory is not followed by the end record')
  const entries: UnzippedEntry[] = []
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error(`bad central header ${i}`)
    const nameLength = buf.readUInt16LE(p + 28)
    const extra = buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
    const offset = buf.readUInt32LE(p + 42)
    if (buf.readUInt32LE(offset) !== 0x04034b50) throw new Error(`bad local header ${i}`)
    // Local header bytes 4–29 repeat central bytes 6–31 (version needed … name length).
    if (!buf.subarray(offset + 4, offset + 30).equals(buf.subarray(p + 6, p + 32)))
      throw new Error(`local header ${i} differs from the central directory`)
    const name = buf.subarray(p + 46, p + 46 + nameLength)
    if (!buf.subarray(offset + 30, offset + 30 + nameLength).equals(name))
      throw new Error(`local name ${i} differs`)
    const method = buf.readUInt16LE(p + 10)
    const compressedSize = buf.readUInt32LE(p + 20)
    const start = offset + 30 + nameLength + buf.readUInt16LE(offset + 28)
    const raw = buf.subarray(start, start + compressedSize)
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw)
    if (data.length !== buf.readUInt32LE(p + 24)) throw new Error(`size of entry ${i} differs`)
    const crc = buf.readUInt32LE(p + 16)
    if (crc32(data) !== crc) throw new Error(`CRC of entry ${i} differs`)
    entries.push({
      name: name.toString('utf8'),
      data,
      method,
      flags: buf.readUInt16LE(p + 8),
      dosTime: buf.readUInt32LE(p + 12),
      crc,
      compressedSize,
    })
    p += 46 + nameLength + extra
  }
  return entries
}
