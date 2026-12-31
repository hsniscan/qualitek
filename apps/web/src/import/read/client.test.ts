// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openWorkbook, type ReaderWorker } from './client.ts'
import type { ReadProgress } from './contract.ts'
import { IMPORT_LIMITS } from './limits.ts'
import type { ReaderReply, ReaderRequest } from './protocol.ts'
import { serveReader, type ReaderPort } from './serve.ts'
import { plainRows, sheetXml, xlsx } from './xlsx.test-support.ts'

interface TestWorker extends ReaderWorker {
  readonly requests: ReaderRequest[]
  readonly terminate: ReturnType<typeof vi.fn<() => void>>
}

/** A Worker in the same thread: messages are copied and arrive later, as in a browser. */
function testWorker(serve: (port: ReaderPort) => void = serveReader): TestWorker {
  let alive = true
  const later = (act: () => void): void => {
    setTimeout(() => {
      if (alive) act()
    })
  }
  const port: ReaderPort = {
    onmessage: null,
    postMessage: (reply) => {
      const data: ReaderReply = structuredClone(reply)
      later(() => worker.onmessage?.({ data } as MessageEvent<ReaderReply>))
    },
  }
  const requests: ReaderRequest[] = []
  const worker: TestWorker = {
    requests,
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage: (request) => {
      requests.push(request)
      const data = structuredClone(request)
      later(() => port.onmessage?.({ data }))
    },
    terminate: vi.fn(() => {
      alive = false
    }),
  }
  serve(port)
  return worker
}

const many = (): Blob => xlsx({ sheet: sheetXml(plainRows(60_000)) })

describe('the reader behind a Worker', () => {
  it('gives the sheets, then the rows in order, one batch at a time', async () => {
    const worker = testWorker()
    const book = await openWorkbook(many(), { createWorker: () => worker })
    expect(book.sheets).toEqual([{ name: 'A & B', hidden: false }])
    const numbers: number[] = []
    const seen: ReadProgress[] = []
    let batches = 0
    const end = await book.read(
      0,
      async (rows) => {
        batches++
        await new Promise((resolve) => setTimeout(resolve, 1))
        numbers.push(...rows.map(({ number }) => number))
      },
      { onProgress: (progress) => seen.push(progress) },
    )
    expect(numbers).toEqual(Array.from({ length: 60_000 }, (_, i) => i + 1))
    expect(end).toEqual({ rowCount: 60_000, merges: [], hiddenColumns: [] })
    expect(worker.requests.filter(({ type }) => type === 'more')).toHaveLength(batches)
    expect(seen.at(-1)?.bytes).toBe(seen.at(-1)?.totalBytes)
    book.close()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('says the reason of a refusal, and ends the Worker if the file does not open', async () => {
    const closed = testWorker()
    await expect(
      openWorkbook(new Blob(['a;b']), { createWorker: () => closed }),
    ).rejects.toMatchObject({ name: 'ReadRefusal', code: 'not_xlsx' })
    expect(closed.terminate).toHaveBeenCalledTimes(1)

    const limits = { ...IMPORT_LIMITS, rows: 5, headingRows: 0 }
    const book = await openWorkbook(many(), { limits, createWorker: () => testWorker() })
    await expect(book.read(0, () => undefined)).rejects.toMatchObject({ code: 'too_many_rows' })
  })

  it('stops one reading and can start another', async () => {
    const book = await openWorkbook(many(), { createWorker: () => testWorker() })
    const stop = new AbortController()
    const onRows = vi.fn(() => {
      stop.abort()
    })
    await expect(book.read(0, onRows, { signal: stop.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect((await book.read(0, () => undefined)).rowCount).toBe(60_000)
    expect(onRows).toHaveBeenCalledTimes(1)
  })

  it('stops the opening by ending the Worker', async () => {
    const worker = testWorker()
    const stop = new AbortController()
    const opening = openWorkbook(many(), { signal: stop.signal, createWorker: () => worker })
    stop.abort()
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' })
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('aborts what is being read when it is closed', async () => {
    const book = await openWorkbook(many(), { createWorker: () => testWorker() })
    const reading = book.read(0, () => {
      book.close()
    })
    await expect(reading).rejects.toMatchObject({ name: 'AbortError' })
    await expect(book.read(0, () => undefined)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('gives the error of the receiver on, and the Worker stops reading', async () => {
    const worker = testWorker()
    const book = await openWorkbook(many(), { createWorker: () => worker })
    const failing = book.read(0, () => Promise.reject(new TypeError('receiver')))
    await expect(failing).rejects.toThrow(new TypeError('receiver'))
    expect(worker.requests.at(-1)?.type).toBe('cancel')
    expect((await book.read(0, () => undefined)).rowCount).toBe(60_000)
  })

  it('does not wait for ever when the Worker breaks', async () => {
    const silent = testWorker(() => undefined)
    const opening = openWorkbook(xlsx(), { createWorker: () => silent })
    silent.onerror?.({} as ErrorEvent)
    await expect(opening).rejects.toMatchObject({ code: 'reader_failed' })

    const garbled = testWorker(() => undefined)
    const other = openWorkbook(xlsx(), { createWorker: () => garbled })
    garbled.onmessageerror?.({} as MessageEvent)
    await expect(other).rejects.toMatchObject({ code: 'reader_failed' })
  })

  describe('when the Worker says nothing', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
    })
    const code = (error: unknown): unknown => (error as { code?: unknown }).code

    it('refuses the opening after a minute, not before', async () => {
      const silent = testWorker(() => undefined)
      const opening = openWorkbook(xlsx(), { createWorker: () => silent }).catch(code)
      await vi.advanceTimersByTimeAsync(59_000)
      expect(silent.terminate).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(2000)
      expect(await opening).toBe('reader_failed')
      expect(silent.terminate).toHaveBeenCalledTimes(1)
    })

    it('refuses the reading too, but gives the receiver all the time it needs', async () => {
      const worker = testWorker((port) => {
        port.onmessage = ({ data }) => {
          if (data.type === 'open') port.postMessage({ type: 'opened', sheets: [] })
          else if (data.type === 'read') port.postMessage({ type: 'rows', id: data.id, rows: [] })
        }
      })
      const opening = openWorkbook(xlsx(), { createWorker: () => worker })
      await vi.advanceTimersByTimeAsync(10)
      const book = await opening
      const slow = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 300_000))
      const reading = book.read(0, slow).catch(code)
      await vi.advanceTimersByTimeAsync(301_000)
      expect(worker.requests.at(-1)?.type).toBe('more')
      expect(worker.terminate).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await reading).toBe('reader_failed')
      expect(vi.getTimerCount()).toBe(0)
    })
  })
})
