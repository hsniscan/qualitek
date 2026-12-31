import { openWorkbook } from './read/client.ts'
import { ReadRefusal, type RefusalCode } from './read/contract.ts'
import { SheetWork } from './sheet-work.ts'

// The page and the Worker that holds the rows. Each call of a method of SheetWork is one message and one answer, in
// their order.

type Methods = {
  [K in keyof SheetWork]: SheetWork[K] extends (...args: infer A) => infer R
    ? (...args: A) => Promise<Awaited<R>>
    : never
}
/** SheetWork as the page has it. */
export interface RemoteWork extends Omit<Methods, 'readSheet' | 'close'> {
  readSheet: (
    sheet: number,
    onRows?: (rows: number) => void,
  ) => Promise<Awaited<ReturnType<SheetWork['readSheet']>>>
  /** Ends the Worker with all it holds; what is still asked fails with an AbortError. */
  close: () => void
}

interface Call {
  readonly id: number
  readonly method: string
  readonly args: readonly unknown[]
}
type Reply =
  | { readonly id: number; readonly rows: number }
  | { readonly id: number; readonly result: unknown }
  /** Null: not the file, the program or the memory failed. */
  | { readonly id: number; readonly refused: RefusalCode | null }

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

export function serveWork(port: WorkerSide, work = new SheetWork(openWorkbook)): void {
  port.onmessage = ({ data: { id, method, args } }) => {
    const answer = async (): Promise<Reply> => {
      try {
        const onRows = (rows: number): void => {
          port.postMessage({ id, rows })
        }
        const call = Reflect.get(work, method) as (this: SheetWork, ...all: unknown[]) => unknown
        const all = method === 'readSheet' ? [args[0], onRows] : args
        return { id, result: await call.apply(work, [...all]) }
      } catch (error) {
        return { id, refused: error instanceof ReadRefusal ? error.code : null }
      }
    }
    void answer().then((reply) => {
      port.postMessage(reply)
    })
  }
}

const startWorker = (): PageSide =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

export function connectWork(createWorker: () => PageSide = startWorker): RemoteWork {
  const worker = createWorker()
  const waiting = new Map<
    number,
    {
      readonly done: (result: unknown) => void
      readonly fail: (reason: Error) => void
      readonly onRows: ((rows: number) => void) | undefined
    }
  >()
  let lastId = 0
  let ended: Error | null = null
  const end = (reason: Error): void => {
    if (ended !== null) return
    ended = reason
    worker.terminate()
    for (const { fail } of waiting.values()) fail(reason)
    waiting.clear()
  }
  worker.onerror = () => {
    end(new ReadRefusal('reader_failed'))
  }
  worker.onmessage = ({ data }) => {
    const one = waiting.get(data.id)
    if (one === undefined) return
    if ('rows' in data) {
      one.onRows?.(data.rows)
      return
    }
    waiting.delete(data.id)
    if ('result' in data) one.done(data.result)
    else one.fail(new ReadRefusal(data.refused ?? 'reader_failed'))
  }
  const ask = (
    method: string,
    args: readonly unknown[],
    onRows?: (rows: number) => void,
  ): Promise<unknown> =>
    new Promise((done, fail) => {
      if (ended !== null) {
        fail(ended)
        return
      }
      lastId += 1
      waiting.set(lastId, { done, fail, onRows })
      worker.postMessage({ id: lastId, method, args })
    })
  const own = {
    readSheet: (sheet: number, onRows?: (rows: number) => void) =>
      ask('readSheet', [sheet], onRows),
    close: () => {
      end(new DOMException('The file was closed', 'AbortError'))
    },
  }
  // A method is a message: the page writes none of them down a second time.
  return new Proxy(own, {
    get: (target, name) => {
      if (name in target) return target[name as keyof typeof own]
      return typeof name === 'string' && name !== 'then'
        ? (...args: readonly unknown[]) => ask(name, args)
        : undefined
    },
  }) as unknown as RemoteWork
}
