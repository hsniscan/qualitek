// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SheetWork } from './sheet-work.ts'
import { bookOf, FILE, HEADINGS, SETUP, trees } from './test-import.ts'
import { ReadRefusal } from './read/contract.ts'
import { connectWork, serveWork, type PageSide, type WorkerSide } from './work-port.ts'

/** Two ends of one line; what goes over it is cloned, as between a page and its Worker. */
function line(work: SheetWork): () => PageSide {
  const worker: WorkerSide = { onmessage: null, postMessage: () => undefined }
  const page: PageSide = {
    ...{ onmessage: null, onerror: null, terminate: () => undefined },
    postMessage: (call) => {
      const data = structuredClone(call)
      queueMicrotask(() => worker.onmessage?.({ data }))
    },
  }
  worker.postMessage = (reply) => {
    const data = structuredClone(reply)
    queueMicrotask(() => page.onmessage?.({ data } as never))
  }
  serveWork(worker, work)
  return () => page
}

describe('the page and the Worker', () => {
  it('say everything in messages that can be cloned', async () => {
    const remote = connectWork(line(new SheetWork(bookOf([HEADINGS, ...trees(3)]))))
    await remote.openFile(new Blob(['x']), SETUP)
    expect((await remote.readSheet(0)).isReady).toBe(true)
    expect((await remote.questions()).isReady).toBe(true)
    expect(await remote.startCompare()).toEqual({ rows: 3 })
    expect((await remote.nextCompare(null, 2))?.rows).toBe(2)
  })

  it('say why a file is not read, and end what is asked when it is closed', async () => {
    const work = new SheetWork(() => Promise.reject(new ReadRefusal('encrypted')))
    const remote = connectWork(line(work))
    await expect(remote.openFile(FILE, SETUP)).rejects.toMatchObject({ code: 'encrypted' })
    const waiting = remote.questions()
    remote.close()
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
    await expect(remote.questions()).rejects.toMatchObject({ name: 'AbortError' })
  })
})
