import type { ExportRow } from '../api/export-schema.ts'
import { ExportSheet, type SheetPlan } from './sheet.ts'

// The page and the Worker that makes the file (decision 0035 §1): the codes of millions of cells and the packing would
// keep the page from answering. One message, one answer, in their order.

type Call =
  | { readonly type: 'begin'; readonly plan: SheetPlan }
  | { readonly type: 'add'; readonly rows: readonly ExportRow[] }
  | { readonly type: 'end' }
/** `failed`: the program or the memory; nothing of the file is said. */
type Reply = { readonly type: 'done'; readonly file?: Blob } | { readonly type: 'failed' }

export interface WorkerSide {
  onmessage: ((event: { readonly data: Call }) => void) | null
  postMessage: (reply: Reply) => void
}
export interface PageSide {
  onmessage: ((event: MessageEvent<Reply>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage: (call: Call) => void
  terminate: () => void
}

export function serveSheet(port: WorkerSide): void {
  let sheet: ExportSheet | null = null
  const answer = (call: Call): Reply => {
    if (call.type === 'begin') sheet = new ExportSheet(call.plan)
    else if (call.type === 'add') sheet?.add(call.rows)
    else if (sheet !== null) return { type: 'done', file: sheet.end() }
    return { type: 'done' }
  }
  port.onmessage = ({ data }) => {
    let reply: Reply
    try {
      reply = answer(data)
    } catch {
      reply = { type: 'failed' }
    }
    port.postMessage(reply)
  }
}

export interface RemoteSheet {
  /** Waited for, so that no more rows are fetched than the Worker keeps up with. */
  readonly add: (rows: readonly ExportRow[]) => Promise<void>
  readonly end: () => Promise<Blob>
  /** Ends the Worker, and with it whatever there is of the file. */
  readonly close: () => void
}

export type ConnectSheet = (plan: SheetPlan) => RemoteSheet

const startWorker = (): PageSide =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

export function connectSheet(
  plan: SheetPlan,
  createWorker: () => PageSide = startWorker,
): RemoteSheet {
  const worker = createWorker()
  let waiting: readonly { done: (file?: Blob) => void; fail: (reason: Error) => void }[] = []
  let ended: Error | null = null
  const close = (reason = new Error('the file was given up')): void => {
    if (ended !== null) return
    ended = reason
    worker.terminate()
    for (const { fail } of waiting) fail(reason)
    waiting = []
  }
  worker.onerror = () => {
    close(new Error('the file could not be made'))
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'failed') {
      close(new Error('the file could not be made'))
      return
    }
    const [next, ...others] = waiting
    waiting = others
    next?.done(data.file)
  }
  const ask = (call: Call): Promise<Blob | undefined> =>
    new Promise((done, fail) => {
      if (ended !== null) {
        fail(ended)
        return
      }
      waiting = [...waiting, { done, fail }]
      worker.postMessage(call)
    })
  const begun = ask({ type: 'begin', plan })
  // Said by the next call.
  begun.catch(() => undefined)
  return {
    add: async (rows) => {
      await ask({ type: 'add', rows })
    },
    end: async () => {
      const file = await ask({ type: 'end' })
      if (file === undefined) throw new Error('no file came')
      return file
    },
    close: () => {
      close()
    },
  }
}
