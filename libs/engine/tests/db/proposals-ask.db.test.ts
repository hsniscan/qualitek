// A value that begins to wait for a yes (decision 0034 §7), written in the table: which values wait, what becomes of the
// rest of the record, and that one who does not see something learns nothing of it. Expected by hand.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Wrote } from '../../src/index.ts'
import { ASKING_DEFINITION, askingIn } from './asking-world.ts'
import type { Asking } from './asking-world.ts'
import { changed, openWriteDatabase, opening, refusalsOf, writtenOf } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'
import { writeRecords } from '../../src/index.ts'

let db: WriteDatabase
let here: Asking
beforeAll(async () => {
  db = await openWriteDatabase(ASKING_DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  here = await askingIn(db)
})
const asked = (wrote: Wrote): readonly string[] =>
  writtenOf(wrote).proposed.map(({ path, isNew }) => `${path}${isNew ? '' : ' waits'}`)

describe('which values wait', () => {
  it('an empty place is written at once, and one where something else stands waits beside the rest', async () => {
    const id = await here.crate({ stamp: 'A' })
    const wrote = await here.write(here.sub, id, {
      stamp: 'B',
      words: 'w',
      sealed_on: '2026-01-02',
    })
    expect(writtenOf(wrote)).toMatchObject({ written: [id], refused: [] })
    expect(asked(wrote)).toEqual(['stamp'])
    expect(await here.dataOf(id)).toMatchObject({
      ...{ stamp: 'A', words: 'w', sealed_on: '2026-01-02', version: 2 },
    })
    const [one] = await here.kept()
    const { rows } = await db.owner.query<{ seq: number }>(
      'select max(seq)::int as seq from record_change where record_id = $1',
      [id],
    )
    expect(one).toMatchObject({
      ...{ recordId: id, path: 'stamp', before: 'A', value: 'B', status: 'open', runId: null },
      ...{ partyId: here.at.us, ownerThen: here.at.us, askedBy: here.sub.userId },
      // what the same request wrote is before it, not after
      ...{ operationId: writtenOf(wrote).operationId, seq: rows[0]?.seq },
    })
  })
  it('to empty a place waits too; the same value is no change', async () => {
    const id = await here.crate({ stamp: 'A' })
    expect(asked(await here.write(here.sub, id, { stamp: 'A' }))).toEqual([])
    expect(asked(await here.write(here.sub, id, { stamp: null }))).toEqual(['stamp'])
    expect(await here.open()).toEqual(['stamp: A -> null'])
  })
  it('whoever may replace it writes it, and nobody is asked', async () => {
    const id = await here.crate({ stamp: 'A' })
    expect(asked(await here.write(here.main, id, { stamp: 'B' }))).toEqual([])
    expect((await here.dataOf(id))['stamp']).toBe('B')
  })
  it('of a request that only asks there is no operation, and the record stays as it was', async () => {
    const id = await here.crate({ stamp: 'A' })
    const before = await here.count('operation')
    const wrote = writtenOf(await here.write(here.sub, id, { stamp: 'B' }))
    expect(wrote).toMatchObject({ operationId: null, written: [], unchanged: [], refused: [] })
    expect(wrote.versions.get(id)).toBe(1)
    expect(await here.count('operation')).toBe(before)
    expect((await here.dataOf(id)).version).toBe(1)
  })
})

describe('what is decided together (decision 237)', () => {
  it('waits together, the empty places too, and nothing else does', async () => {
    const id = await here.crate({ sealed_on: '2026-01-01', seal: 'ok' })
    const wrote = await here.write(here.sub, id, {
      ...{ seal: 'bad', sealed_on: '2026-01-01', seal_no: 'N2', stamp: 'S' },
    })
    expect(asked(wrote).toSorted()).toEqual(['seal', 'seal_no'])
    expect((await here.open()).toSorted()).toEqual(['seal: ok -> bad', 'seal_no: null -> N2'])
    const now = await here.dataOf(id)
    expect(now).toMatchObject({ seal: 'ok', stamp: 'S' })
    expect(now).not.toHaveProperty('seal_no')
  })
  it('an empty one that comes later waits with what waits already', async () => {
    const id = await here.crate({ seal: 'ok' })
    await here.write(here.sub, id, { seal: 'bad' })
    expect(asked(await here.write(here.colleague, id, { seal_no: 'N2' }))).toEqual(['seal_no'])
    expect(await here.dataOf(id)).not.toHaveProperty('seal_no')
  })
  it('without one that is replaced they are written', async () => {
    const id = await here.crate({ seal: 'ok' })
    expect(asked(await here.write(here.sub, id, { seal_no: 'N2' }))).toEqual([])
    expect(await here.dataOf(id)).toMatchObject({ seal: 'ok', seal_no: 'N2' })
  })
  it('whoever may replace them writes them, whatever a colleague waits for', async () => {
    const id = await here.crate({ seal: 'ok' })
    await here.write(here.sub, id, { seal: 'bad' })
    const sealer = await db.person(here.at, ['sealer'], here.at.us)
    expect(asked(await here.write(sealer, id, { seal_no: 'N2' }))).toEqual([])
    expect(await here.dataOf(id)).toMatchObject({ seal: 'ok', seal_no: 'N2' })
  })
  it('who does not see one of them does not learn that it waits', async () => {
    const id = await here.crate({ seal_no: 'N1' })
    await here.write(here.sub, id, { seal_no: 'N2' })
    const blind = await db.person(here.at, ['blind_sub'], here.at.us)
    expect(asked(await here.write(blind, id, { seal: 'ok' }))).toEqual([])
    expect((await here.dataOf(id))['seal']).toBe('ok')
  })
})

describe('the value that stands there, sent once more', () => {
  const back = (wrote: Wrote): unknown => writtenOf(wrote).withdrawn
  it('takes back what waits at that place and is told, of a colleague too', async () => {
    const id = await here.crate({ stamp: 'A', seal: 'ok' })
    await here.write(here.sub, id, { stamp: 'B', seal: 'bad' })
    const wrote = await here.write(here.colleague, id, { stamp: 'A' })
    expect(writtenOf(wrote)).toMatchObject({ unchanged: [id], proposed: [], operationId: null })
    expect(back(wrote)).toEqual([{ recordId: id, path: 'stamp' }])
    expect(await here.open()).toEqual(['seal: ok -> bad'])
    expect((await here.kept()).find(({ path }) => path === 'stamp')).toMatchObject({
      ...{ status: 'withdrawn', decidedBy: here.colleague.userId, decidedFor: here.at.us },
    })
    expect(back(await here.write(here.colleague, id, { stamp: 'A' }))).toBeUndefined()
  })
  it('does nothing for a page that does not know of it, or in a record that is refused', async () => {
    const id = await here.crate({ stamp: 'A' })
    await here.write(here.sub, id, { stamp: 'B' })
    expect(back(await here.write(here.sub, id, { stamp: 'A' }, { proposes: null }))).toBeUndefined()
    await here.write(here.sub, id, { stamp: 'A', packed: 'no day' })
    expect(await here.open()).toEqual(['stamp: A -> B'])
  })
  it('leaves what another side has asked for, and says nothing of it', async () => {
    const id = await here.crate({ stamp: 'A' })
    const site = await db.person(here.at, ['site'], null)
    await here.write(here.sub, id, { stamp: 'B' })
    expect(back(await here.write(site, id, { stamp: 'A' }))).toBeUndefined()
    expect(await here.open()).toEqual(['stamp: A -> B'])
  })
  it('an empty place that is written at once takes back what waited there', async () => {
    const id = await here.crate({ stamp: 'A' })
    await here.write(here.sub, id, { stamp: 'B' })
    await here.write(here.main, id, { stamp: null })
    const wrote = await here.write(here.sub, id, { stamp: 'C' }, { version: 2 })
    expect(writtenOf(wrote)).toMatchObject({ written: [id], proposed: [] })
    expect(back(wrote)).toEqual([{ recordId: id, path: 'stamp' }])
    expect(await here.open()).toEqual([])
  })
})

describe('what is not asked for', () => {
  it('a page that does not know of it is answered as before, and nothing is written', async () => {
    const id = await here.crate({ stamp: 'A' })
    for (const proposes of [null, false]) {
      const wrote = await here.write(here.sub, id, { stamp: 'B', words: 'w' }, { proposes })
      expect(refusalsOf(wrote)).toEqual(['field_read_only stamp:field_read_only'])
    }
    expect(await here.dataOf(id)).not.toHaveProperty('words')
    expect(await here.kept()).toEqual([])
  })
  it('a link: only a plain value waits', async () => {
    const boxes = [randomUUID(), randomUUID()] as const
    await db.write(
      here.at,
      here.main,
      opening(boxes.map((id) => ({ type: 'box', id, values: { box_no: id } }))),
    )
    const id = await here.crate({ guard: { id: boxes[0] } })
    const wrote = await here.write(here.sub, id, { guard: { id: boxes[1] } })
    expect(refusalsOf(wrote)).toEqual(['field_read_only guard:field_read_only'])
  })
  it('a gathered value written by hand, full or empty', async () => {
    const id = await here.crate({ gathered: { looks: { left: { outcome: 'red' } } } })
    for (const [changes, path] of [
      [{ outcome: 'blue' }, 'outcome'],
      [{ looks: { left: { outcome: 'blue' } } }, 'looks.outcome'],
    ] as const) {
      const wrote = await here.write(here.sub, id, changes)
      expect(refusalsOf(wrote)).toEqual([`validation_failed ${path}:field_read_only`])
      expect(refusalsOf(await here.write(here.sub, id, changes, { proposes: null }))).toEqual(
        refusalsOf(wrote),
      )
    }
    expect(await here.kept()).toEqual([])
  })
  it('nothing of a record that is refused for something else', async () => {
    const id = await here.crate({ stamp: 'A' })
    const wrote = await here.write(here.sub, id, { stamp: 'B', packed: 'no day' })
    expect(writtenOf(wrote).refused).toHaveLength(1)
    expect(await here.write(here.sub, id, { stamp: 'B' }, { version: 7 })).toMatchObject({
      refused: [{ code: 'version_conflict' }],
    })
    // found out only once the record was compared with the others
    const taken = await here.write(here.sub, id, { stamp: 'B', crate_no: await here.crate() })
    expect(taken).toMatchObject({ refused: [{ code: 'key_taken' }], proposed: [] })
    expect(await here.kept()).toEqual([])
  })
  it('a field or a record that is not seen is answered as one that is not there', async () => {
    const full = await here.crate({ stamp: 'A' })
    const empty = await here.crate()
    const theirs = await here.crate({ stamp: 'A' }, here.at.them)
    const blind = await db.person(here.at, ['blind_sub'], here.at.us)
    const answer = async (who: typeof blind, id: string, name: string): Promise<string> => {
      const wrote = await here.write(who, id, { [name]: 'B', words: 'w' })
      return JSON.stringify(wrote).replaceAll(id, 'ID').replaceAll(name, 'NAME')
    }
    const none = await answer(blind, full, 'nowhere')
    expect(await answer(blind, full, 'stamp')).toBe(none)
    expect(await answer(blind, empty, 'stamp')).toBe(none)
    expect(await answer(here.sub, theirs, 'stamp')).toBe(
      await answer(here.sub, randomUUID(), 'stamp'),
    )
    expect(await here.kept()).toEqual([])
  })
})

describe('once more', () => {
  it('another value of the same side takes the place of the first; the same one is waiting already', async () => {
    const id = await here.crate({ stamp: 'A' })
    await here.write(here.sub, id, { stamp: 'B' })
    expect(asked(await here.write(here.colleague, id, { stamp: 'B' }))).toEqual(['stamp waits'])
    expect(await here.kept()).toHaveLength(1)
    expect(asked(await here.write(here.colleague, id, { stamp: 'C' }))).toEqual(['stamp'])
    expect(await here.open()).toEqual(['stamp: A -> C'])
    expect((await here.kept()).find(({ status }) => status !== 'open')).toMatchObject({
      ...{ value: 'B', status: 'withdrawn', askedBy: here.sub.userId },
      ...{ decidedBy: here.colleague.userId, decidedFor: here.at.us },
    })
  })
  it('the same value waits anew where something else stands by now', async () => {
    const id = await here.crate({ stamp: 'A' })
    await here.write(here.sub, id, { stamp: 'B' })
    await here.write(here.main, id, { stamp: 'Z' })
    expect(asked(await here.write(here.sub, id, { stamp: 'B' }, { version: 2 }))).toEqual(['stamp'])
    expect(await here.open()).toEqual(['stamp: Z -> B'])
  })
  it('another side asks beside it, and learns nothing of the first', async () => {
    const id = await here.crate({ stamp: 'A' })
    const site = await db.person(here.at, ['site'], null)
    await here.write(here.sub, id, { stamp: 'B' })
    expect(asked(await here.write(site, id, { stamp: 'B' }))).toEqual(['stamp'])
    expect(await here.open()).toEqual(['stamp: A -> B', 'stamp: A -> B'])
  })
  it('the same request asks once, with and without something that was written', async () => {
    const id = await here.crate({ stamp: 'A' })
    const [only, both] = [randomUUID(), randomUUID()]
    const first = writtenOf(await here.write(here.sub, id, { stamp: 'B' }, { requestId: only }))
    expect(await here.write(here.sub, id, { stamp: 'B' }, { requestId: only })).toMatchObject({
      ...{ outcome: 'replayed', operationId: null, written: [], notWritten: [] },
      proposed: first.proposed,
    })
    // whatever became of it since
    await here.withdraw(here.sub, [first.proposed[0]?.id ?? ''])
    await here.write(here.sub, id, { stamp: 'B' }, { requestId: only })
    expect(await here.open()).toEqual([])

    const change = { stamp: 'C', words: 'w' }
    const second = writtenOf(await here.write(here.sub, id, change, { requestId: both }))
    expect(await here.write(here.sub, id, change, { requestId: both })).toMatchObject({
      ...{ outcome: 'replayed', operationId: second.operationId, written: [id], notWritten: [] },
      proposed: second.proposed,
    })
    expect(await here.kept()).toHaveLength(2)
  })
  it('a request that fails after all has asked for nothing', async () => {
    const id = await here.crate({ stamp: 'A' })
    const row = { ...changed('crate', id, 1, { stamp: 'B', words: 'w' }), proposes: true }
    await expect(
      db.write(here.at, here.sub, async (tx, writer) => {
        await writeRecords(tx, writer, {
          ...{ requestId: randomUUID(), person: here.sub.userId },
          rows: [row],
        })
        throw new Error('the line broke')
      }),
    ).rejects.toThrow('the line broke')
    expect(await here.kept()).toEqual([])
    expect((await here.dataOf(id)).version).toBe(1)
  })
})

describe('taking it back', () => {
  it('only whoever asked does; for anybody else it is not there', async () => {
    const id = await here.crate({ stamp: 'A' })
    const wrote = writtenOf(await here.write(here.sub, id, { stamp: 'B' }))
    const [mine = ''] = wrote.proposed.map((one) => one.id)
    const nobodys = randomUUID()
    for (const who of [here.colleague, here.main])
      expect(await here.withdraw(who, [mine, nobodys])).toEqual({
        ...{ outcome: 'withdrawn', withdrawn: [] },
        skipped: [mine, nobodys].map((one) => ({ id: one, code: 'not_found' })),
      })
    expect(await here.open()).toHaveLength(1)
    const done = { outcome: 'withdrawn', withdrawn: [mine], skipped: [] }
    expect(await here.withdraw(here.sub, [mine])).toEqual(done)
    // its answer was lost
    expect(await here.withdraw(here.sub, [mine])).toEqual(done)
    expect(await here.kept()).toMatchObject([
      { status: 'withdrawn', decidedBy: here.sub.userId, decidedFor: here.at.us },
    ])
  })
  it('one that another value of their side took the place of is taken back already', async () => {
    const id = await here.crate({ stamp: 'A' })
    const [mine = ''] = writtenOf(await here.write(here.sub, id, { stamp: 'B' })).proposed.map(
      (one) => one.id,
    )
    await here.write(here.colleague, id, { stamp: 'C' })
    expect(await here.withdraw(here.sub, [mine])).toMatchObject({ withdrawn: [mine], skipped: [] })
    expect(await here.open()).toEqual(['stamp: A -> C'])
  })
  it('not once somebody has decided, nor on a record that is another company’s by now', async () => {
    const [id, other] = [await here.crate({ stamp: 'A' }), await here.crate({ stamp: 'A' })]
    const ask = async (on: string): Promise<string> =>
      writtenOf(await here.write(here.sub, on, { stamp: 'B' })).proposed[0]?.id ?? ''
    const [decided, moved] = [await ask(id), await ask(other)]
    await db.owner.query(
      `update value_proposal set status = 'rejected', decided_by = $2, decided_at = now() where id = $1`,
      [decided, here.main.userId],
    )
    await db.owner.query('update record set party_id = $2 where id = $1', [other, here.at.them])
    expect(await here.withdraw(here.sub, [decided, moved])).toMatchObject({
      withdrawn: [],
      skipped: [
        { id: decided, code: 'decided' },
        { id: moved, code: 'not_found' },
      ],
    })
  })
  it('two who ask and one who takes back at once leave one that waits, or none', async () => {
    const id = await here.crate({ stamp: 'A' })
    const wrote = writtenOf(await here.write(here.sub, id, { stamp: 'B' }))
    const [mine = ''] = wrote.proposed.map((one) => one.id)
    const wait = { limitMs: 20_000 }
    const ask = (who: typeof here.sub, stamp: string): Promise<Wrote> =>
      db.write(
        here.at,
        who,
        opening([{ ...changed('crate', id, 1, { stamp }), proposes: true } as never]),
        wait,
      )
    const done = await Promise.all([
      ask(here.sub, 'C'),
      ask(here.colleague, 'D'),
      here.withdraw(here.sub, [mine]),
    ])
    expect(done.map(({ outcome }) => outcome)).toEqual(['written', 'written', 'withdrawn'])
    expect(await here.open()).toHaveLength(1)
    expect(await here.kept()).toHaveLength(3)
  })
})
