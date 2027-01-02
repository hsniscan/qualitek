// Values a file asks for (decision 0034 §7): what the comparison says of them, what a part does, and what becomes of them
// when the upload is undone. Expected by hand.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  acceptProposals,
  compareRows,
  IMPORT_LIMITS,
  importingAccess,
  mayReplace,
  operationOfRun,
  tellOperationPage,
  writtenByFile,
} from '../../src/index.ts'
import type { Cell, ChunkWritten, CompareAnswer } from '../../src/index.ts'
import { ASKING_DEFINITION, askingIn, filed } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { fresh } from './import-world.ts'
import { lastSeqs, openMark, sourceOf } from './own-world.ts'
import { openWriteDatabase } from './write-world.ts'
import type { WriteDatabase, Writer } from './write-world.ts'

let db: WriteDatabase
let here: Asking
beforeAll(async () => {
  db = await openWriteDatabase(ASKING_DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  here = await askingIn(db)
})
type Response = Extract<ChunkWritten, { outcome: 'written' }>['response']
const replyOf = (sent: ChunkWritten): Response => {
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
  return sent.response
}
const knows = { proposes: true }
/** One part, by a page that knows of values that wait. */
const load = async (
  who: Writer,
  rows: Parameters<Asking['up']['send']>[3],
  more: object = knows,
): Promise<{ readonly run: string; readonly reply: Response }> => {
  const run = await here.up.open(who)
  return { run, reply: replyOf(await here.up.send(who, run, 1, rows, { last: true, ...more })) }
}
const whyOf = ({ left = [] }: Response): readonly string[] =>
  left.map(({ row, path, why }) => `${String(row)} ${path} ${why}`).toSorted()
const LEFT_RED = { gathered: { looks: { left: { outcome: 'red' } } } }

describe('a part', () => {
  it('asks where others upload and nothing stands, item by item, and writes the rest', async () => {
    const id = await here.crate(LEFT_RED)
    const { run, reply } = await load(here.sub, [
      filed(id, { words: 'w', looks: { left: { outcome: 'blue' }, right: { outcome: 'blue' } } }),
    ])
    expect(reply).toMatchObject({ refused: [], written: [{ id, version: 2 }], proposed: 1 })
    expect(whyOf(reply)).toEqual(['1 left.outcome stands'])
    expect(await here.open()).toEqual(['right.outcome: null -> blue'])
    expect(await here.kept()).toMatchObject([{ runId: run, operationId: null }])
    expect(await here.dataOf(id)).toMatchObject({
      ...{ words: 'w', looks: { left: { outcome: 'red' } } },
    })
    expect((await here.dataOf(id))['looks']).toEqual({ left: { outcome: 'red' } })
  })
  it('whoever uploads them writes them', async () => {
    const id = await here.crate()
    const { reply } = await load(here.main, [filed(id, { outcome: 'blue', stamp: 'B' })])
    expect(reply).toMatchObject({ proposed: 0, left: [] })
    expect(await here.dataOf(id)).toMatchObject({ outcome: 'blue', stamp: 'B' })
  })
  it('a text that does not fit leaves the place empty, and none is asked for', async () => {
    const id = await here.crate()
    await load(here.main, [filed(id, {}, { texts: { outcome: 'hm' } })])
    const { reply } = await load(here.sub, [filed(id, { outcome: 'blue' }, { version: 2 })])
    expect(reply.proposed).toBe(1)
    const other = await here.crate()
    const text = filed(other, { words: 'w' }, { texts: { outcome: 'hm' } })
    const second = (await load(here.sub, [text])).reply
    expect(second).toMatchObject({ refused: [], proposed: 0, written: [{ id: other }] })
    expect(whyOf(second)).toEqual(['1 outcome text'])
    expect(await here.open()).toEqual(['outcome: null -> blue'])
  })
  it('of a record it only opens such a value is left out', async () => {
    const site = await db.person(here.at, ['site'], null)
    const row = fresh(4, { owner: here.at.us, outcome: 'blue', stamp: 'B' })
    const { reply } = await load(site, [row])
    expect(reply).toMatchObject({ refused: [], written: [{ id: row.id }], proposed: 0 })
    expect(whyOf(reply)).toEqual(['4 outcome new'])
    const data = await here.dataOf(row.id)
    expect(data).toMatchObject({ stamp: 'B' })
    expect(data).not.toHaveProperty('outcome')
  })
  it('only asking opens no operation, and the same part again asks once', async () => {
    const id = await here.crate({ stamp: 'A' })
    const before = await here.count('operation')
    const run = await here.up.open(here.sub)
    const rows = [filed(id, { stamp: 'B', outcome: 'blue' })]
    const first = replyOf(await here.up.send(here.sub, run, 1, rows, { last: true, ...knows }))
    expect(first).toMatchObject({ written: [], unchanged: [], refused: [], proposed: 2, left: [] })
    const again = replyOf(await here.up.send(here.sub, run, 1, rows, { last: true, ...knows }))
    expect(again).toEqual({ ...first, replayed: true })
    expect(await here.count('operation')).toBe(before)
    expect(await here.kept()).toHaveLength(2)
  })
  it('the same value of another file is waiting already', async () => {
    const id = await here.crate()
    await load(here.sub, [filed(id, { outcome: 'blue' })])
    const { reply } = await load(here.colleague, [filed(id, { outcome: 'blue' }, { line: 7 })])
    expect(reply.proposed).toBe(0)
    expect(whyOf(reply)).toEqual(['7 outcome waits'])
    expect(await here.kept()).toHaveLength(1)
  })
  it('a page that does not know of it is answered as before', async () => {
    const id = await here.crate({ stamp: 'A' })
    const { reply } = await load(here.sub, [filed(id, { stamp: 'B', words: 'w' })], {})
    expect(reply).toMatchObject({
      written: [],
      proposed: 0,
      refused: [{ code: 'field_read_only' }],
    })
    expect(reply).not.toHaveProperty('left')
    expect(await here.kept()).toEqual([])
  })
})

const compared = (
  who: Writer,
  id: string,
  cells: Readonly<Record<string, Cell>>,
  more: object = knows,
): Promise<CompareAnswer | undefined> =>
  db.write(here.at, who, async (tx, writer) => {
    const row = { row: 1, as: null, cells: { crate_no: { value: id }, ...cells } }
    const file = { importId: 'crates', runId: null, opens: [], standIn: {}, rows: [row], ...more }
    const parts = { importingAccess, mayReplace, operationOf: operationOfRun, openMark: () => null }
    const answer = await compareRows(tx, writer, { type: 'crate', file }, parts)
    if (!answer.ok) throw new Error(answer.code)
    return answer.rows[0]
  })

describe('the comparison', () => {
  it('says of each value whether it is written, waits, waits already, or stays out', async () => {
    const id = await here.crate({ stamp: 'A', seal: 'ok', ...LEFT_RED })
    await load(here.colleague, [filed(id, { stamp: 'B' })])
    const cells = {
      ...{ words: { value: 'w' }, stamp: { value: 'B' }, seal: { value: 'bad' } },
      ...{ seal_no: { value: 'N' }, outcome: { value: 'blue' } },
      ...{ 'left.outcome': { value: 'blue' }, 'right.outcome': { value: 'blue' } },
    }
    const answer = await compared(here.sub, id, cells)
    if (answer?.is !== 'differs') throw new Error(answer?.is)
    expect(answer.cells.map(({ path, approval }) => [path, approval])).toEqual([
      ['words', null],
      ['seal', 'replace'],
      ['seal_no', 'replace'],
      ['outcome', 'fill'],
      ['right.outcome', 'fill'],
    ])
    expect(answer).toMatchObject({
      ...{ locked: [], waits: ['stamp'] },
      stands: [{ path: 'left.outcome', now: { value: 'red' }, next: { value: 'blue' } }],
    })
    // and the part does what was said
    const changes = {
      ...{ words: 'w', stamp: 'B', seal: 'bad', seal_no: 'N', outcome: 'blue' },
      looks: { left: { outcome: 'blue' }, right: { outcome: 'blue' } },
    }
    const { reply } = await load(here.sub, [filed(id, changes)])
    expect(reply.proposed).toBe(4)
    expect(whyOf(reply)).toEqual(['1 left.outcome stands', '1 stamp waits'])
  })
  it('says `locked` to a page that does not know of it', async () => {
    const id = await here.crate({ stamp: 'A' })
    const cells = { stamp: { value: 'B' }, outcome: { value: 'blue' } }
    const answer = await compared(here.sub, id, cells, {})
    expect(answer).toMatchObject({ is: 'differs', cells: [], locked: ['stamp', 'outcome'] })
    expect(answer).not.toHaveProperty('stands')
    expect(answer).not.toHaveProperty('waits')
  })
  it('of a field that is not seen it says what it says of none, whatever stands or waits there', async () => {
    const full = await here.crate({ stamp: 'A', gathered: { outcome: 'red' } })
    const empty = await here.crate()
    await load(here.sub, [filed(full, { stamp: 'B' }), filed(empty, { outcome: 'blue' })])
    const blind = await db.person(here.at, ['blind_sub'], here.at.us)
    const said = async (id: string, path: string): Promise<string> =>
      JSON.stringify(await compared(blind, id, { [path]: { value: 'blue' } }))
        .replaceAll(id, 'ID')
        .replaceAll(path, 'PATH')
    const none = await said(full, 'nowhere')
    for (const id of [full, empty])
      for (const path of ['stamp', 'outcome']) expect(await said(id, path)).toBe(none)
  })
  it('of a new record it names what is left out', async () => {
    const site = await db.person(here.at, ['site'], null)
    const cells = { outcome: { value: 'blue' as const }, stamp: { value: 'B' } }
    expect(await compared(site, 'NEW-1', cells)).toMatchObject({ is: 'new', leftOut: ['outcome'] })
  })
})

describe('a second file (C1)', () => {
  const STOOD = { seal: 'ACC', sealed_on: '2026-01-01', seal_no: 'N1' }
  const FIRST = { seal: 'REJ', sealed_on: '2026-02-02', seal_no: 'N2' }
  type Seals = Readonly<Record<string, string | null>>
  /** What the page does: it compares, and sends what it was told to. `gone`: what it was told would be taken back. */
  const upload = async (
    who: Writer,
    id: string,
    { values, version = 1 }: { readonly values: Seals; readonly version?: number },
  ): Promise<{ readonly gone: readonly string[]; readonly reply: Response | null }> => {
    const cells = Object.fromEntries(
      Object.entries(values).map(([path, value]) => [
        path,
        value === 'yok' ? { text: value } : { value },
      ]),
    )
    const answer = await compared(who, id, cells)
    if (answer?.is !== 'differs') return { gone: [], reply: null }
    const { withdraws = [], waits = [], texts } = answer
    const sides = [...withdraws, ...answer.cells].flatMap(({ path, next }) =>
      next !== null && 'value' in next ? [[path, next.value] as const] : [],
    )
    const again = waits.map((path) => [path, values[path]] as const)
    const changes = Object.fromEntries([...sides, ...again])
    const { reply } = await load(who, [filed(id, changes, { version, texts })])
    const gone = withdraws.map(({ path }) => path).toSorted()
    expect((reply.withdrawn ?? []).map(({ path }) => path).toSorted()).toEqual(gone)
    return { gone, reply }
  }

  it('never leaves values of two files waiting beside each other', async () => {
    const id = await here.crate(STOOD)
    await upload(here.sub, id, { values: FIRST })
    expect(await here.open()).toHaveLength(3)
    const second = { seal: 'ACC', sealed_on: '2026-03-03', seal_no: 'N3' }
    expect((await upload(here.colleague, id, { values: second })).gone).toEqual(['seal'])
    expect((await here.open()).toSorted()).toEqual([
      'seal_no: N1 -> N3',
      'sealed_on: 2026-01-01 -> 2026-03-03',
    ])
  })
  it('that says what stands there takes that back alone, and is told so before', async () => {
    const id = await here.crate(STOOD)
    await upload(here.sub, id, { values: FIRST })
    const cells = { seal: { value: 'ACC' } }
    expect(await compared(here.sub, id, cells)).toMatchObject({
      ...{ is: 'differs', cells: [], locked: [], stands: [], waits: [] },
      withdraws: [
        { path: 'seal', now: { value: 'ACC' }, asked: { value: 'REJ' }, next: { value: 'ACC' } },
      ],
    })
    const { reply } = await upload(here.sub, id, { values: STOOD })
    expect(reply).toMatchObject({ unchanged: [id], written: [], proposed: 0, left: [] })
    expect(await here.open()).toEqual([])
    expect(await compared(here.sub, id, cells)).toMatchObject({ is: 'same' })
  })
  it('with an empty cell leaves what waits there, whatever it says of the rest (240)', async () => {
    const id = await here.crate({ ...STOOD, stamp: 'A' })
    await upload(here.sub, id, { values: { ...FIRST, stamp: 'B' } })
    const some = { seal: 'REJ', sealed_on: null, seal_no: null, stamp: null, words: 'w' }
    expect((await upload(here.sub, id, { values: some })).gone).toEqual([])
    expect(await here.open()).toHaveLength(4)
    const other = { seal: 'REJ', sealed_on: '2026-03-03', seal_no: null, stamp: null }
    const { gone } = await upload(here.sub, id, { values: other, version: 2 })
    expect(gone).toEqual([])
    expect((await here.open()).toSorted()).toEqual([
      'seal: ACC -> REJ',
      'seal_no: N1 -> N2',
      'sealed_on: 2026-01-01 -> 2026-03-03',
      'stamp: A -> B',
    ])
  })
  it('that brings only the day joins the result that waits (240)', async () => {
    const id = await here.crate({ seal: 'ACC' })
    await upload(here.sub, id, { values: { seal: 'REJ' } })
    const day = { sealed_on: '2026-02-02' }
    const { gone, reply } = await upload(here.colleague, id, { values: day })
    expect(gone).toEqual([])
    expect(reply).toMatchObject({ written: [], proposed: 1 })
    expect(await here.open()).toEqual(['seal: ACC -> REJ', 'sealed_on: null -> 2026-02-02'])
    expect(await here.dataOf(id)).not.toHaveProperty('sealed_on')
  })
  // the record has ACC and nothing else; the corrected file brings `second`
  const CORRECTED = { seal: 'ACC', sealed_on: '2026-03-03', seal_no: 'N3' }
  it.each<{ why: string; first: Seals; second: Seals; waiting: readonly string[] }>([
    { why: 'only the result waited', first: { seal: 'REJ' }, second: CORRECTED, waiting: [] },
    { why: 'all of it waited, and gives way (B1)', first: FIRST, second: CORRECTED, waiting: [] },
    {
      why: 'the number is not in the file, and waits on',
      ...{ first: FIRST, second: { seal: 'ACC', sealed_on: '2026-03-03' } },
      waiting: ['seal_no: null -> N2', 'sealed_on: null -> 2026-03-03'],
    },
    {
      why: 'the file says the day that waits once more',
      ...{ first: FIRST, second: { ...CORRECTED, sealed_on: '2026-02-02' } },
      waiting: ['seal_no: null -> N3', 'sealed_on: null -> 2026-02-02'],
    },
    {
      why: 'the result itself is asked for anew',
      ...{ first: FIRST, second: { ...CORRECTED, seal: 'CUT' } },
      waiting: ['seal: ACC -> CUT', 'seal_no: null -> N3', 'sealed_on: null -> 2026-03-03'],
    },
  ])('an empty place is written at once unless another waits: $why', async (one) => {
    const id = await here.crate({ seal: 'ACC' })
    await upload(here.sub, id, { values: one.first })
    await upload(here.sub, id, { values: one.second })
    expect((await here.open()).toSorted()).toEqual(one.waiting)
    const data = await here.dataOf(id)
    expect(data['seal']).toBe('ACC')
    if (one.waiting.length === 0) expect(data).toMatchObject(CORRECTED)
    else for (const path of ['sealed_on', 'seal_no']) expect(data).not.toHaveProperty(path)
  })
  it('names what gives way for another value, and whose it is, before it is written', async () => {
    const id = await here.crate({ stamp: 'A' })
    await upload(here.sub, id, { values: { stamp: 'B' } })
    const cells = { stamp: { value: 'C' } }
    const waitedOf = async (who: Writer): Promise<unknown> => {
      const answer = await compared(who, id, cells)
      return answer?.is === 'differs' ? answer.cells[0]?.waited : answer?.is
    }
    expect(await waitedOf(here.sub)).toEqual({ asked: { value: 'B' }, by: null })
    const [told] = await here.told(here.colleague)
    expect(told?.askedBy).toMatchObject({ id: here.sub.userId })
    expect(await waitedOf(here.colleague)).toEqual({ asked: { value: 'B' }, by: told?.askedBy })
    // of another side, and where the field is not seen, there is nothing to tell
    const site = await db.person(here.at, ['site'], null)
    expect(await waitedOf(site)).toBeUndefined()
    const blind = await db.person(here.at, ['blind_sub'], here.at.us)
    expect(JSON.stringify(await compared(blind, id, cells))).not.toContain('waited')
    const back = { stamp: { value: 'A' } }
    expect(await compared(here.colleague, id, back)).toMatchObject({
      withdraws: [{ path: 'stamp', asked: { value: 'B' }, by: told?.askedBy }],
    })
    const { reply } = await upload(here.colleague, id, { values: { stamp: 'C' } })
    expect(reply).toMatchObject({ proposed: 1, replaced: 1 })
    expect(reply).not.toHaveProperty('withdrawn')
  })
  it('sums up what the whole upload asked for and took back, part by part', async () => {
    const crate = (): Promise<string> => here.crate({ stamp: 'A' })
    const [a, b, c] = [await crate(), await crate(), await crate()]
    for (const id of [a, b]) await load(here.sub, [filed(id, { stamp: 'B' })])
    const run = await here.up.open(here.sub)
    const send = async (part: number, row: ReturnType<typeof filed>): Promise<Response> =>
      replyOf(await here.up.send(here.sub, run, part, [row], { last: part === 3, ...knows }))
    const one = { records: 1, proposed: 1, withdrawn: 0, replaced: 1 }
    expect((await send(1, filed(a, { stamp: 'C' }))).run.asked).toEqual(one)
    // what says what stands there leaves the record unchanged, and is counted so
    const two = { ...one, withdrawn: 1 }
    expect((await send(2, filed(b, { stamp: 'A' }))).run.asked).toEqual(two)
    expect(await here.up.look(here.sub, run)).toMatchObject({ asked: two })
    const three = { ...two, proposed: 2 }
    expect((await send(3, filed(c, { stamp: 'C', words: 'w' }))).run.asked).toEqual(three)
    // before it is undone the person is told that two of them do not come back
    expect(await here.up.check(here.sub, run)).toMatchObject({
      response: { proposals: { open: 2, accepted: 0, closed: 2 } },
    })
    await here.up.undoAll(here.sub, run)
    expect(await here.open()).toEqual([])
  })
  it('the same file again changes nothing of what waits', async () => {
    const id = await here.crate({ seal: 'ACC' })
    await upload(here.sub, id, { values: FIRST })
    const before = await here.kept()
    expect(before).toHaveLength(3)
    expect((await upload(here.sub, id, { values: FIRST })).gone).toEqual([])
    expect(await here.kept()).toEqual(before)
  })
  it('of another side takes nothing back and is not told that there is anything', async () => {
    const [id, free] = [await here.crate(STOOD), await here.crate(STOOD)]
    await upload(here.sub, id, { values: FIRST })
    const site = await db.person(here.at, ['site'], null)
    const cells = Object.fromEntries(
      Object.entries(STOOD).map(([path, value]) => [path, { value }]),
    )
    const said = async (one: string): Promise<string> =>
      JSON.stringify(await compared(site, one, cells)).replaceAll(one, 'ID')
    expect(await said(id)).toBe(await said(free))
    const { reply } = await load(site, [filed(id, STOOD)])
    expect(reply).not.toHaveProperty('withdrawn')
    expect(await here.open()).toHaveLength(3)
  })
  it('nothing is told or taken of a field the person does not see', async () => {
    const id = await here.crate(STOOD)
    await upload(here.sub, id, { values: FIRST })
    const blind = await db.person(here.at, ['blind_sub'], here.at.us)
    const { gone } = await upload(blind, id, { values: { seal: 'ACC' } })
    expect(gone).toEqual(['seal'])
    expect((await here.open()).toSorted()).toEqual([
      'seal_no: N1 -> N2',
      'sealed_on: 2026-01-01 -> 2026-02-02',
    ])
  })
  it('a page that does not know of it takes nothing back', async () => {
    const id = await here.crate(STOOD)
    await upload(here.sub, id, { values: FIRST })
    const { reply } = await load(here.sub, [filed(id, STOOD)], {})
    expect(reply).toMatchObject({ unchanged: [id] })
    expect(reply).not.toHaveProperty('withdrawn')
    expect(await here.open()).toHaveLength(3)
  })
  it('a text that cannot be read is not written beside what waits with it (O2)', async () => {
    const id = await here.crate({ seal: 'ACC' })
    const values = { seal: 'REJ', seal_no: 'N2', sealed_on: 'yok' }
    const answer = await compared(here.sub, id, {
      ...{ seal: { value: 'REJ' }, seal_no: { value: 'N2' }, sealed_on: { text: 'yok' } },
    })
    expect(answer).toMatchObject({
      ...{ is: 'differs', texts: {}, kept: [{ path: 'sealed_on', text: 'yok' }] },
      cells: [{ path: 'seal' }, { path: 'seal_no' }],
    })
    const { sealed_on: text, ...changes } = values
    const row = filed(id, changes, { texts: { sealed_on: text } })
    const { reply } = await load(here.sub, [row])
    expect(reply).toMatchObject({ written: [], proposed: 2, kept: [] })
    expect(whyOf(reply)).toEqual(['1 sealed_on text'])
    expect(await here.dataOf(id)).toMatchObject({ seal: 'ACC', version: 1 })
    // with nothing that waits it is written as ever, and so it is by whoever may replace
    const free = await here.crate()
    const red = { texts: { sealed_on: 'yok' } }
    expect((await load(here.sub, [filed(free, { seal: 'REJ' }, red)])).reply.left).toEqual([])
    const all = (await load(here.main, [filed(id, changes, red)])).reply
    for (const one of [free, id])
      expect(await here.dataOf(one)).toMatchObject({ $text: { sealed_on: 'yok' } })
    expect(all.left).toEqual([])
  })
  it('a text where others upload is told as one that is not written, not as closed', async () => {
    const id = await here.crate()
    const answer = await compared(here.sub, id, {
      ...{ words: { value: 'w' }, outcome: { text: 'hm' } },
    })
    expect(answer).toMatchObject({ locked: [], kept: [{ path: 'outcome', text: 'hm' }] })
  })
})

describe('undoing the upload', () => {
  const undone = async (run: string, part: number): Promise<object> => {
    const answer = await here.up.undo(here.sub, run, part)
    if (answer.outcome !== 'undone') throw new Error(answer.outcome)
    return answer.response
  }
  it('takes back all that waits, and leaves what was accepted', async () => {
    const ids = [await here.crate({ stamp: 'A' }), await here.crate({ stamp: 'A' })] as const
    const run = await here.up.open(here.sub)
    for (const [n, id] of ids.entries())
      await here.up.send(
        ...([
          here.sub,
          run,
          n + 1,
          [filed(id, { stamp: 'B', words: 'w', outcome: 'blue' })],
        ] as const),
        { last: n === 1, ...knows },
      )
    const [accepted] = (await here.kept()).filter(({ path }) => path === 'stamp')
    // as a yes does it: an operation of its own
    const yes = await here.write(
      here.main,
      accepted?.recordId ?? '',
      { stamp: 'B' },
      { version: 2 },
    )
    await db.owner.query(
      `update value_proposal set status = 'accepted', decided_by = $2, decided_at = now(), operation_id = $3
        where id = $1`,
      [accepted?.id, here.main.userId, 'operationId' in yes ? yes.operationId : null],
    )
    expect(await here.up.check(here.sub, run)).toMatchObject({
      response: { proposals: { open: 3, accepted: 1, closed: 0 } },
    })
    expect(await undone(run, 2)).toMatchObject({ accepted: 1, run: { status: 'undoing' } })
    expect(await here.open()).toEqual([])
    expect(await undone(run, 1)).toMatchObject({ accepted: 1, run: { status: 'undone' } })
    expect((await here.kept()).map(({ status }) => status).toSorted()).toEqual([
      ...['accepted', 'withdrawn', 'withdrawn', 'withdrawn'],
    ])
    const closed = (await here.kept()).find(({ status }) => status === 'withdrawn')
    expect(closed).toMatchObject({ decidedBy: here.sub.userId, decidedFor: here.at.us })
    const data = await here.dataOf(accepted?.recordId ?? '')
    expect(data['stamp']).toBe('B')
    expect(data).not.toHaveProperty('words')
  })
  it('many are taken back part by part; until then nobody is told of them, and they count for nothing', async () => {
    const id = await here.crate({ stamp: 'A', seal: 'ok' })
    const run = await here.up.open(here.sub)
    for (const part of [1, 2, 3])
      await here.up.send(
        ...([
          here.sub,
          run,
          part,
          [filed(id, { stamp: `B${String(part)}`, seal: 'bad' })],
        ] as const),
        { last: part === 3, ...knows },
      )
    const AT_ONCE = IMPORT_LIMITS.chunk.values
    await db.owner.query(
      `insert into value_proposal (id, account_id, project_id, run_id, record_type, record_id, record_seq, path,
                                   value, party_id, owner_party_id, created_by)
       select ('00000000-0000-8000-a000-' || lpad(n::text, 12, '0'))::uuid,
              account_id, project_id, run_id, record_type, record_id, record_seq, 'many_' || n, '"x"'::jsonb,
              party_id, owner_party_id, created_by
         from value_proposal cross join generate_series(1, $2::int) n where run_id = $1 and status = 'open' and path = 'stamp'`,
      [run, 2 * AT_ONCE],
    )
    const waiting = async (): Promise<number> =>
      (
        await db.owner.query<{ n: number }>(
          `select count(*)::int as n from value_proposal where run_id = $1 and status = 'open'`,
          [run],
        )
      ).rows[0]?.n ?? 0
    expect(await waiting()).toBe(2 * AT_ONCE + 2)
    const isOpen = ({ status }: { readonly status: string }): boolean => status === 'open'
    expect((await here.told(here.main)).filter(isOpen)).toHaveLength(2)

    expect(await undone(run, 3)).toMatchObject({ run: { status: 'undoing' } })
    expect(await waiting()).toBe(AT_ONCE + 2)
    expect((await here.told(here.main)).filter(isOpen)).toEqual([])
    expect((await here.told(here.sub)).filter(isOpen)).toEqual([])
    // the same value is asked for anew: the one that goes does not stand for it, nor does anything wait with it
    const { reply } = await load(here.colleague, [filed(id, { stamp: 'B3' })])
    expect(reply).toMatchObject({ proposed: 1, left: [] })
    const beside = await here.write(here.colleague, id, { seal_no: 'N2' })
    expect(beside).toMatchObject({ written: [id], proposed: [] })
    expect(await undone(run, 2)).toMatchObject({ run: { status: 'undoing' } })
    expect(await undone(run, 1)).toMatchObject({ run: { status: 'undone' } })
    expect(await waiting()).toBe(0)
    expect(await here.open()).toEqual(['stamp: A -> B3'])
  })
  it('of one that only asked: whoever uploaded finds it among the operations and undoes it', async () => {
    const id = await here.crate({ stamp: 'A' })
    const { run } = await load(here.sub, [filed(id, { stamp: 'B' })])
    const listed = async (who: Writer): Promise<readonly unknown[]> =>
      (
        await db.write(here.at, who, (tx, writer) =>
          tellOperationPage(tx, writer, null, { limit: 50, bulk: true }),
        )
      ).operations.flatMap((one) => one.import?.id ?? [])
    expect(await listed(here.sub)).toEqual([run])
    expect(await listed(here.colleague)).toEqual([])
    expect(await here.up.check(here.sub, run)).toMatchObject({
      response: { ok: true, proposals: { open: 1, accepted: 0, closed: 0 } },
    })
    await here.up.undoAll(here.sub, run)
    expect(await here.open()).toEqual([])
    expect(await here.up.look(here.sub, run)).toMatchObject({ status: 'undone' })
  })
  it('an upload that asked for nothing is answered as before', async () => {
    const id = await here.crate()
    const { run } = await load(here.sub, [filed(id, { words: 'w' })], {})
    const checked = await here.up.check(here.sub, run)
    expect(checked).toMatchObject({ outcome: 'checked' })
    expect(JSON.stringify(checked)).not.toContain('proposals')
    expect(await undone(run, 1)).not.toHaveProperty('accepted')
  })
})

describe('a file that was taken out of the table and comes back (decision 0035 §5)', () => {
  const SOURCE = sourceOf('file')
  const PATHS = ['stamp', 'seal', 'words']
  const markOf = async (id: string): Promise<string> =>
    `${id}:${String((await lastSeqs(db, [id])).get(id))}`
  const sent = async (
    who: Writer,
    id: string,
    changes: object,
    source = SOURCE,
  ): Promise<string> => {
    const run = await here.up.open(who, 'crates', undefined, source)
    replyOf(await here.up.send(who, run, 1, [filed(id, changes)], { last: true, ...knows }))
    return run
  }
  const againFor = async (who: Writer, mark: string, source = SOURCE): Promise<unknown> => {
    const asked = { type: 'crate', source, marks: [openMark(mark)], paths: PATHS }
    const found = await db.write(here.at, who, (tx, writer) => writtenByFile(tx, writer, asked))
    return found?.[0]?.map((n) => PATHS[n])
  }
  const asked = (
    who: Writer,
    { id, mark }: { readonly id: string; readonly mark: string },
    stamp: string,
    isAgain: boolean,
  ): Promise<CompareAnswer | undefined> =>
    db.write(here.at, who, async (tx, writer) => {
      const own = { mark, touched: ['stamp'], ...(isAgain ? { again: ['stamp'] } : {}) }
      const cells = { crate_no: { value: id }, stamp: { value: stamp } }
      const rows = [{ row: 1, as: null, cells, own }]
      const file = { importId: 'crates', runId: null, opens: [], standIn: {}, rows, ...knows }
      const parts = { importingAccess, mayReplace, operationOf: operationOfRun, openMark }
      const of = { type: 'crate', file: { ...file, fileSource: SOURCE } }
      const answer = await compareRows(tx, writer, of, parts)
      if (!answer.ok) throw new Error(answer.code)
      return answer.rows[0]
    })

  it('takes back what it asked for once it has the value of before again, and says so first', async () => {
    const id = await here.crate({ stamp: 'A' })
    const row = { id, mark: await markOf(id) }
    await sent(here.sub, id, { stamp: 'B' })
    expect(await againFor(here.sub, row.mark)).toEqual(['stamp'])
    expect(await asked(here.sub, row, 'A', true)).toMatchObject({
      ...{ is: 'differs', cells: [] },
      withdraws: [{ path: 'stamp', now: { value: 'A' }, asked: { value: 'B' }, by: null }],
    })
    // while the file has what was asked for, it goes on waiting
    expect(await asked(here.sub, row, 'B', false)).toMatchObject({
      ...{ is: 'differs', cells: [], withdraws: [], waits: ['stamp'] },
    })
    await sent(here.sub, id, { stamp: 'A' })
    expect(await here.open()).toEqual([])
    expect(await againFor(here.sub, row.mark)).toEqual([])
  })
  it('a colleague with a copy of the file takes back nothing, and nobody of another side is told', async () => {
    const id = await here.crate({ stamp: 'A' })
    const mark = await markOf(id)
    await sent(here.sub, id, { stamp: 'B' })
    expect(await againFor(here.colleague, mark)).toBeUndefined()
    // also when they have uploaded theirs, for another crate
    await sent(here.colleague, await here.crate({ stamp: 'A' }), { stamp: 'C' })
    expect(await againFor(here.colleague, mark)).toEqual([])
    expect(await asked(here.colleague, { id, mark }, 'A', true)).toMatchObject({ is: 'same' })
    const site = await db.person(here.at, ['site'], null)
    for (const who of [here.main, site]) {
      expect(await againFor(who, mark)).toBeUndefined()
      expect(JSON.stringify(await asked(who, { id, mark }, 'A', true))).not.toContain('"B"')
    }
  })
  it('shows, not sure, a value it asked for and was given, once it has the one of before again', async () => {
    const id = await here.crate({ stamp: 'A', seal: 'ACC' })
    const row = { id, mark: await markOf(id) }
    await sent(here.sub, id, { stamp: 'B' })
    const [waits] = await here.kept()
    const yes = await db.write(here.at, here.main, (tx, writer) => {
      const grant = writer.access.record('crate', 'read')
      if (grant === null) throw new Error('reads no crates')
      return acceptProposals(tx, writer, grant, {
        ...{ requestId: randomUUID(), person: here.main.userId, ids: [waits?.id ?? ''] },
      })
    })
    expect(yes).toMatchObject({ outcome: 'accepted', written: [waits?.id] })
    expect(await againFor(here.sub, row.mark)).toEqual(['stamp'])
    expect(await asked(here.sub, row, 'A', true)).toMatchObject({
      ...{ is: 'differs' },
      cells: [{ path: 'stamp', now: { value: 'B' }, next: { value: 'A' }, changedSince: true }],
    })
    // what the main company writes itself is not of the file, nor is it for a colleague
    await here.write(here.main, id, { seal: 'REJ' }, { version: 2 })
    expect(await againFor(here.sub, row.mark)).toEqual(['stamp'])
    await sent(here.colleague, await here.crate({ stamp: 'A' }), { stamp: 'C' })
    expect(await againFor(here.colleague, row.mark)).toEqual([])
  })
  it('says nothing of what came another way, was closed, or goes with an upload that is undone', async () => {
    const id = await here.crate({ stamp: 'A', seal: 'ACC' })
    const row = { id, mark: await markOf(id) }
    await load(here.sub, [filed(id, { stamp: 'B' })])
    // the file is known by another upload, which asked for something else
    const run = await sent(here.sub, id, { seal: 'REJ' })
    expect(await againFor(here.sub, row.mark)).toEqual(['seal'])
    // a cell nobody has touched takes back nothing another file asked for
    expect(await asked(here.sub, row, 'A', true)).toMatchObject({ is: 'same' })
    expect(await againFor(here.sub, row.mark, sourceOf('other'))).toBeUndefined()
    await here.up.undoAll(here.sub, run)
    expect(await againFor(here.sub, row.mark)).toBeUndefined()
    expect(await here.open()).toEqual(['stamp: A -> B'])
  })
  /** The crate with these values deleted in the file. */
  const deleted = (
    who: Writer,
    id: string,
    clears: readonly string[],
  ): Promise<CompareAnswer | undefined> =>
    db.write(here.at, who, async (tx, writer) => {
      const own = { mark: await markOf(id), touched: clears, clears }
      const rows = [{ row: 1, as: null, cells: { crate_no: { value: id } }, own }]
      const file = { importId: 'crates', runId: null, opens: [], standIn: {}, rows, ...knows }
      const of = { ...file, fileSource: SOURCE }
      const parts = { importingAccess, mayReplace, operationOf: operationOfRun, openMark }
      const answer = await compareRows(tx, writer, { type: 'crate', file: of }, parts)
      if (!answer.ok) throw new Error(answer.code)
      return answer.rows[0]
    })
  const clearing = async (
    who: Writer,
    id: string,
    clears: readonly string[],
  ): Promise<Response> => {
    const run = await here.up.open(who, 'crates', undefined, SOURCE)
    const { version } = await here.dataOf(id)
    const rows = [{ ...filed(id, {}, { version }), clears }]
    return replyOf(await here.up.send(who, run, 1, rows, { last: true, ...knows }))
  }
  it('a deleted value that is theirs to replace alone is asked for, and stands until the yes', async () => {
    const id = await here.crate({ stamp: 'A' })
    expect(await deleted(here.sub, id, ['stamp'])).toMatchObject({
      ...{ is: 'differs', cells: [], stands: [] },
      clears: [{ path: 'stamp', now: { value: 'A' }, approval: 'replace' }],
    })
    expect(await clearing(here.sub, id, ['stamp'])).toMatchObject({ proposed: 1, written: [] })
    expect(await here.open()).toEqual(['stamp: A -> null'])
    expect(await here.dataOf(id)).toMatchObject({ stamp: 'A' })
    // it waits already: nothing is asked once more
    const again = await deleted(here.sub, id, ['stamp'])
    expect(again).toMatchObject({ is: 'differs', waits: ['stamp'] })
    expect(again).not.toHaveProperty('clears')
    // who may replace it deletes it
    expect(await deleted(here.main, id, ['stamp'])).toMatchObject({
      clears: [{ path: 'stamp', approval: null }],
    })
    expect(await clearing(here.main, id, ['stamp'])).toMatchObject({ proposed: 0 })
    expect(await here.dataOf(id)).not.toHaveProperty('stamp')
  })
  it('a deleted value takes the place of what waits there, and says so first', async () => {
    const id = await here.crate({ stamp: 'A' })
    await sent(here.sub, id, { stamp: 'B' })
    expect(await deleted(here.sub, id, ['stamp'])).toMatchObject({
      clears: [{ path: 'stamp', now: { value: 'A' }, waited: { asked: { value: 'B' }, by: null } }],
    })
    await clearing(here.sub, id, ['stamp'])
    expect(await here.open()).toEqual(['stamp: A -> null'])
  })
  it('a result that was uploaded is deleted by nobody', async () => {
    const id = await here.crate({ gathered: { outcome: 'blue' } })
    for (const who of [here.main, here.sub]) {
      const answer = await deleted(who, id, ['outcome'])
      expect(answer).toMatchObject({ notCleared: [{ path: 'outcome', why: 'loaded' }] })
      expect(answer).not.toHaveProperty('clears')
      expect((await clearing(who, id, ['outcome'])).refused).toMatchObject([
        { id, code: 'validation_failed', fields: [{ path: 'outcome' }] },
      ])
    }
    expect(await here.dataOf(id)).toMatchObject({ outcome: 'blue' })
    expect(await here.open()).toEqual([])
  })
  it('says nothing of a place where nothing stood: an empty cell takes back nothing (240)', async () => {
    const id = await here.crate()
    const mark = await markOf(id)
    await sent(here.sub, id, { outcome: 'blue' })
    const of = { type: 'crate', source: SOURCE, marks: [openMark(mark)], paths: ['outcome'] }
    expect(await here.open()).toEqual(['outcome: null -> blue'])
    expect(
      await db.write(here.at, here.sub, (tx, writer) => writtenByFile(tx, writer, of)),
    ).toEqual([[]])
  })
})
