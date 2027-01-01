// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { SheetWork } from './sheet-work.ts'
import { bookOf, FILE, HEADINGS, SETUP, STANDING, trees } from './test-import.ts'
import { DAY, good, GOOD, LATER, rowsOf, WIDE } from './fix/test-fixes.ts'
import { ReadRefusal } from './read/contract.ts'
import { TOP, TWICE, UNTIL } from './test-then.ts'
import { ThenWork } from './then-work.ts'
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

  it('say which texts are no option, and what is said of them', async () => {
    const rows = [HEADINGS, ...trees(2).map((row) => row.with(4, 'O'))]
    const remote = connectWork(line(new SheetWork(bookOf(rows))))
    await remote.openFile(new Blob(['x']), SETUP)
    await remote.readSheet(0)
    const { isReady, spellings } = await remote.questions()
    expect(isReady).toBe(false)
    expect(spellings).toMatchObject({
      ...{
        misfits: [],
        lists: [{ paths: ['kind'], asked: [{ text: 'O', cells: 2, said: null }] }],
      },
    })
    const id = spellings.lists[0]?.asked[0]?.id ?? ''
    expect((await remote.saySpelling(id, 'oak')).isReady).toBe(true)
    await remote.startCompare()
    expect(JSON.parse((await remote.nextCompare(null, 9))?.text ?? '')).toMatchObject({
      rows: [{ cells: { kind: { value: 'oak' } } }, { cells: { kind: { value: 'oak' } } }],
    })
  })

  it('say what stands in, and what is said of a row that may be there', async () => {
    const rows = [
      ['Region', 'Tree no', 'Kind'],
      ['R-9', 'T1', 'Oak'],
    ]
    const remote = connectWork(line(new SheetWork(bookOf(rows))))
    await remote.openFile(new Blob(['x']), STANDING)
    expect(await remote.readSheet(0)).toMatchObject({
      standIns: [{ holder: 'forest', by: 'region' }],
    })
    expect((await remote.setPartMissing('grove', true)).isReady).toBe(true)
    await remote.startCompare()
    const asked = async (): Promise<unknown> =>
      JSON.parse((await remote.nextCompare(null, 9))?.text ?? 'null')
    expect(await asked()).toMatchObject({ standIn: { forest: 'region' }, rows: [{ as: null }] })
    const base = { row: 2, links: {}, texts: {}, many: [], kept: [], doubts: [] }
    const one = { id: 'x', key: 'F-1 / T-1', canWrite: true, stoodIn: false } as const
    await remote.compared([{ ...base, is: 'new', similar: [{ ...one, why: 'no_part' }] }])
    expect((await remote.settle()).already.alone).toEqual({ count: 1, open: 1 })
    expect(await remote.sayAlready(0, { as: 'x' })).toEqual({ rows: 1 })
    expect(await asked()).toMatchObject({ rows: [{ as: 'x' }] })
    await remote.compared([{ ...base, is: 'same', id: 'x', version: 1, key: 'F-1 / T-1' }])
    expect((await remote.settle()).groups.same.count).toBe(1)
    expect(await remote.alreadyRows('alone', 0, 9)).toMatchObject([{ said: { as: 'x' } }])
  })

  it('say what is proposed of values in a wrong column, and what is moved', async () => {
    const swapped = [DAY, 'Ann', LATER, ...GOOD.slice(3)]
    const remote = connectWork(line(new SheetWork(bookOf(rowsOf(...good(3), swapped)))))
    await remote.openFile(new Blob(['x']), WIDE)
    await remote.readSheet(0)
    for (let next = await remote.nextFixTexts(); next !== null; next = await remote.nextFixTexts())
      await remote.fixTextsTold(
        next.path,
        next.texts,
        next.texts.map((id) => (id === 'Ann' ? { id } : { missing: true as const })),
      )
    const { proposals } = await remote.findFixes()
    expect(proposals).toMatchObject([{ count: 1, said: null }])
    const [{ id } = { id: '' }] = proposals
    expect(await remote.fixRows(id, 0, 9)).toMatchObject([
      { row: 5, cells: { felled: 'Ann', 'keepers[0]': '2026-06-20' } },
    ])
    await remote.sayFix({ id, do: 'move' })
    expect((await remote.goOnFromFixes()).isSeen).toBe(true)
    await remote.startCompare()
    const { rows } = JSON.parse((await remote.nextCompare(null, 9))?.text ?? '') as {
      rows: unknown[]
    }
    expect(rows[3]).toMatchObject({ cells: { felled: { value: '2026-06-20' } } })
  })

  it('ask the second reading of the rows by its own name', async () => {
    const rows = [TOP, ['T1', 'North', 1, 'P1', UNTIL]]
    const remote = connectWork(line(new ThenWork(bookOf(rows))))
    await remote.openFile(new Blob(['x']), TWICE)
    await remote.readSheet(0)
    expect(await remote.secondMapping()).toMatchObject({ status: 'ready' })
    await remote.startCompare()
    expect(await remote.second.startCompare()).toEqual({ rows: 0 })
    expect(await remote.second.waitingRows(0, 9)).toEqual([
      { row: 2, key: ['P1'], hostKey: ['T1'] },
    ])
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
