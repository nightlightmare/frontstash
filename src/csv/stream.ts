import type { CsvOptions } from './types'
import { createWriter } from './writer'

/**
 * Streams CSV one row per chunk, pulling rows lazily. The concatenated output is identical
 * to `toCSV(rows, opts)`. Accepts sync and async iterables.
 */
export function toCSVStream<R extends object>(
  rows: Iterable<R> | AsyncIterable<R>,
  opts?: CsvOptions<R>,
): ReadableStream<string> {
  const writer = createWriter(opts)
  const it: Iterator<R> | AsyncIterator<R> =
    Symbol.asyncIterator in rows ? rows[Symbol.asyncIterator]() : rows[Symbol.iterator]()
  return new ReadableStream<string>({
    async pull(controller) {
      const next = await it.next()
      if (!next.done) return controller.enqueue(writer.row(next.value))
      const tail = writer.end()
      if (tail) controller.enqueue(tail)
      controller.close()
    },
    async cancel(reason) {
      await it.return?.(reason)
    },
  })
}
