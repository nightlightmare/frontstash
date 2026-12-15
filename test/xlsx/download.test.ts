// @vitest-environment happy-dom
/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadXLSX, toXLSX } from '../../src/xlsx'
import { unzip } from '../unzip'

let clicks: string[]
let blobs: Blob[]

beforeEach(() => {
  clicks = []
  blobs = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob)
    return `blob:test/${blobs.length}`
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(this.download)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const rows = [{ name: 'Иван', total: 1.5, at: new Date(Date.UTC(2024, 0, 2)) }]

describe('downloadXLSX', () => {
  it('saves the toXLSX workbook with the XLSX MIME type under a sanitized name', async () => {
    await expect(downloadXLSX(rows, 'q1:report.xlsx', { timeZone: 'UTC' })).resolves.toBeUndefined()
    expect(clicks).toEqual(['q1_report.xlsx'])
    expect(blobs).toHaveLength(1)
    expect(blobs[0]!.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    const got = (await unzip(blobs[0]!)).map((e) => [e.name, e.data.toString('utf8')])
    const want = (await unzip(await toXLSX(rows, { timeZone: 'UTC' }))).map((e) => [
      e.name,
      e.data.toString('utf8'),
    ])
    expect(got).toEqual(want)
  })

  it('rejects with the abort reason and starts no download', async () => {
    const reason = new Error('stop')
    await expect(downloadXLSX(rows, 'a.xlsx', { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    )
    const ctrl = new AbortController()
    async function* late() {
      yield rows[0]!
      ctrl.abort('late')
    }
    await expect(downloadXLSX(late(), 'a.xlsx', { signal: ctrl.signal })).rejects.toBe('late')
    expect(clicks).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('rejects with a RangeError beyond the limits and starts no download', async () => {
    await expect(downloadXLSX([{ a: 'x'.repeat(32768) }], 'a.xlsx')).rejects.toThrow(RangeError)
    expect(clicks).toEqual([])
  })
})
