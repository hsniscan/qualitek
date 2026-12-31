import {
  ReadRefusal,
  type ReadOptions,
  type RowsReceiver,
  type SheetEnd,
  type SheetInfo,
} from './contract.ts'
import type { ImportLimits } from './limits.ts'
import { OPEN_ID, type ReaderReply, type ReaderRequest } from './protocol.ts'

/** What is used of a Worker, so that a test can put another one in its place. */
export interface ReaderWorker {
  onmessage: ((event: MessageEvent<ReaderReply>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  onmessageerror: ((event: MessageEvent) => void) | null
  postMessage: (request: ReaderRequest) => void
  terminate: () => void
}

export interface OpenWorkbook {
  readonly sheets: readonly SheetInfo[]
  readonly read: (sheet: number, onRows: RowsReceiver, options?: ReadOptions) => Promise<SheetEnd>
  /** Ends the Worker and frees its memory. What is still being read is aborted. */
  readonly close: () => void
}

interface Waiting {
  readonly reply: (reply: ReaderReply) => void
  readonly fail: (reason: unknown) => void
}

/** The Worker answers many times a second; after this long without a word it is taken for dead. */
const SILENCE_MS = 60_000

const startWorker = (): ReaderWorker =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

/**
 * Opens an .xlsx in a Worker of its own, so the page never freezes. It throws a `ReadRefusal` for a
 * file that is not read, and the reason of the signal if it was aborted. The caller closes it.
 */
export async function openWorkbook(
  file: Blob,
  options: {
    readonly signal?: AbortSignal | undefined
    readonly limits?: ImportLimits | undefined
    readonly createWorker?: () => ReaderWorker
  } = {},
): Promise<OpenWorkbook> {
  const { signal, limits, createWorker = startWorker } = options
  signal?.throwIfAborted()
  const worker = createWorker()
  const waiting = new Map<number, Waiting>()
  let lastId = OPEN_ID
  let ended: { readonly reason: unknown } | undefined

  const endWith = (reason: unknown): void => {
    if (ended) return
    ended = { reason }
    worker.terminate()
    const all = [...waiting.values()]
    waiting.clear()
    for (const { fail } of all) fail(reason)
  }
  const close = (): void => {
    endWith(new DOMException('The file was closed', 'AbortError'))
  }
  worker.onmessage = ({ data }) => {
    waiting.get(data.type === 'opened' ? OPEN_ID : data.id)?.reply(data)
  }
  const broken = (): void => {
    endWith(new ReadRefusal('reader_failed'))
  }
  worker.onerror = broken
  worker.onmessageerror = broken

  /** Sends a request and waits for the reply that ends it. */
  const ask = <T>(
    id: number,
    request: ReaderRequest,
    signal: AbortSignal | undefined,
    onAbort: (reason: unknown) => void,
    onReply: (
      reply: ReaderReply,
      done: (result: T) => void,
      fail: (reason: unknown) => void,
    ) => void | Promise<void>,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const abort = (): void => {
        onAbort(signal?.reason)
        fail(signal?.reason)
      }
      let silence: ReturnType<typeof setTimeout> | undefined
      const listen = (): void => {
        clearTimeout(silence)
        silence = setTimeout(broken, SILENCE_MS)
      }
      const settle = (): void => {
        clearTimeout(silence)
        waiting.delete(id)
        signal?.removeEventListener('abort', abort)
      }
      const done = (result: T): void => {
        settle()
        resolve(result)
      }
      const fail = (reason: unknown): void => {
        settle()
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the reason of the signal is given on as it is
        reject(reason)
      }
      waiting.set(id, {
        fail,
        reply: (reply) => {
          clearTimeout(silence)
          if (reply.type === 'refused') {
            fail(new ReadRefusal(reply.code))
            return
          }
          // While the receiver is busy, it is the Worker that waits.
          void Promise.resolve(onReply(reply, done, fail)).then(() => {
            if (waiting.has(id)) listen()
          })
        },
      })
      signal?.addEventListener('abort', abort)
      worker.postMessage(request)
      listen()
    })

  let sheets: readonly SheetInfo[]
  try {
    sheets = await ask<readonly SheetInfo[]>(
      OPEN_ID,
      { type: 'open', file, limits },
      signal,
      endWith,
      (reply, done) => {
        if (reply.type === 'opened') done(reply.sheets)
      },
    )
  } catch (error) {
    close()
    throw error
  }

  const read: OpenWorkbook['read'] = async (sheet, onRows, { signal, onProgress } = {}) => {
    signal?.throwIfAborted()
    if (ended) throw ended.reason
    const id = ++lastId
    const cancel = (): void => {
      worker.postMessage({ type: 'cancel', id })
    }
    return ask<SheetEnd>(id, { type: 'read', id, sheet }, signal, cancel, (reply, done, fail) => {
      if (reply.type === 'progress') onProgress?.(reply.progress)
      else if (reply.type === 'end') done(reply.end)
      else if (reply.type === 'rows') {
        return (async () => {
          try {
            await onRows(reply.rows)
          } catch (error) {
            cancel()
            fail(error)
            return
          }
          if (waiting.has(id)) worker.postMessage({ type: 'more', id })
        })()
      }
      return undefined
    })
  }
  return { sheets, read, close }
}
