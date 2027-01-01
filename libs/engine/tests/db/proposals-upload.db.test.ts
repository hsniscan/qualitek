// Values a file asks for (decision 0034 §7): what the comparison says of them, what a part does, and what becomes of them
// when the upload is undone. Expected by hand.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  compareRows,
  importingAccess,
  mayReplace,
  operationOfRun,
  tellOperationPage,
} from '../../src/index.ts'
import type { Cell, ChunkWritten, CompareAnswer } from '../../src/index.ts'
import { ASKING_DEFINITION, askingIn, filed } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { fresh } from './import-world.ts'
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

describe('the comparison', () => {
  const compared = (
    who: Writer,
    id: string,
    cells: Readonly<Record<string, Cell>>,
    more: object = knows,
  ): Promise<CompareAnswer | undefined> =>
    db.write(here.at, who, async (tx, writer) => {
      const row = { row: 1, as: null, cells: { crate_no: { value: id }, ...cells } }
      const file = { importId: 'crates', runId: null, opens: [], standIn: {}, rows: [row], ...more }
      const parts = { importingAccess, mayReplace, operationOf: operationOfRun }
      const answer = await compareRows(tx, writer, { type: 'crate', file }, parts)
      if (!answer.ok) throw new Error(answer.code)
      return answer.rows[0]
    })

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

describe('undoing the upload', () => {
  const undone = async (run: string, part: number): Promise<object> => {
    const answer = await here.up.undo(here.sub, run, part)
    if (answer.outcome !== 'undone') throw new Error(answer.outcome)
    return answer.response
  }
  it('takes back with its first step all that waits, and leaves what was accepted', async () => {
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
      response: { proposals: { open: 3, accepted: 1 } },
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
      response: { ok: true, proposals: { open: 1, accepted: 0 } },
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
