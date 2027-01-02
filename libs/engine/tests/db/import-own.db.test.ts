// Rows of a file that was taken out of the table and comes back (decision 0035 §5: E5, E6, E7).
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { CompareAnswer, MovedAnswer } from '../../src/index.ts'
import { COMPARE_DEFINITION, compared, put, ref, val } from './compare-world.ts'
import type { Cells, Desk } from './compare-world.ts'
import { lastSeqs, openMark } from './own-world.ts'
import { changed, erased, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'
import { change } from '../support.ts'

/** Seals without places as well: a list an upload only adds to. */
const DEFINITION: JsonObject = change(COMPARE_DEFINITION, {
  at: ['record_types', 'joint', 'fields', 'papers'],
  set: { label: { tr: 'x', en: 'x' }, type: 'link', to: 'paper', many: true },
})
let db: WriteDatabase
let desk: Desk
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())

const NAMES = ['sheet', 'other', 'piece', 'paper', 'second', 'k1', 'k2', 'joint', 'twin'] as const
const at = Object.fromEntries(NAMES.map((name) => [name, ''])) as Record<
  (typeof NAMES)[number],
  string
>
let mark = ''
const FILE: Cells = {
  ...{ sheet: ref('S-1'), piece: ref('P-01'), joint_no: val('W01'), paper: ref('WP-1') },
  ...{ kind: val('red'), size: val(4), 'seals[0]': ref('K-1'), papers: ref('WP-1; WP-2') },
}
const joint = (no: string, more: object = {}): JsonObject => ({
  ...{ sheet: { id: at.sheet }, piece: { id: at.piece }, joint_no: no, kind: 'red', size: 4 },
  ...more,
})
const markOf = async (id: string): Promise<string> =>
  `${id}:${String((await lastSeqs(db, [id])).get(id))}`
beforeEach(async () => {
  const project = await db.project()
  desk = { db, at: project, who: await db.person(project, ['loader']) }
  for (const name of NAMES) at[name] = randomUUID()
  await put(
    desk,
    row('sheet', { sheet_no: 'S-1' }, at.sheet),
    row('sheet', { sheet_no: 'S-2' }, at.other),
    row('paper', { paper_no: 'WP-1', owner: project.us }, at.paper),
    row('paper', { paper_no: 'WP-2', owner: project.us }, at.second),
    row('seal', { seal_no: 'K-1', owner: project.us }, at.k1),
    row('seal', { seal_no: 'K-2', owner: project.us }, at.k2),
  )
  await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-01' }, at.piece))
  await put(
    desk,
    row(
      'joint',
      joint('W01', {
        ...{ firm: project.us, paper: { id: at.paper } },
        seals: { set: [{ slot: 0, id: at.k1 }] },
        papers: { add: [{ id: at.paper }, { id: at.second }] },
      }),
      at.joint,
    ),
  )
  mark = await markOf(at.joint)
})

const own = async (
  cells: Cells,
  touched: readonly string[],
  more: { answer?: MovedAnswer; mark?: string; as?: string; desk?: Desk } = {},
): Promise<CompareAnswer> => {
  const said = { mark: more.mark ?? mark, touched, ...(more.answer && { answer: more.answer }) }
  const rows = [{ row: 1, as: more.as ?? null, cells: { ...FILE, ...cells }, own: said }]
  const [answer] = await compared(more.desk ?? desk, [], { rows }, { openMark })
  if (answer === undefined) throw new Error('no answer')
  return answer
}
const cellsOf = (answer: CompareAnswer): object =>
  answer.is === 'differs'
    ? Object.fromEntries(
        answer.cells.map(({ path, next, changedSince, sinceUnknown }) => [
          path,
          [next, sinceUnknown === true ? 'unknown' : changedSince ? 'changed' : 'same'],
        ]),
      )
    : { is: answer.is }

describe('a row of a known mark', () => {
  it('is its record, whatever the number is called by now, and only what was touched counts', async () => {
    await put(desk, changed('sheet', at.sheet, 1, { sheet_no: 'S-1A' }))
    await put(desk, row('sheet', { sheet_no: 'S-1' }))
    const answer = await own({ size: val(7), kind: val('blue') }, ['size'])
    expect(answer).toMatchObject({ is: 'differs', id: at.joint, formerKey: null, locked: [] })
    expect(cellsOf(answer)).toEqual({ size: [{ value: 7 }, 'same'] })
    expect(answer.links).toEqual({})
  })

  it('is found when its number belongs to another one today', async () => {
    await put(desk, changed('joint', at.joint, 1, { joint_no: 'W09' }))
    await put(desk, row('joint', joint('W01'), at.twin))
    expect(await own({ size: val(7) }, ['size'])).toMatchObject({ is: 'differs', id: at.joint })
    // the number it has today, written by hand
    const same = await own({ joint_no: val('w09'), size: val(7) }, ['joint_no', 'size'])
    expect(same).toMatchObject({ is: 'differs', id: at.joint })
    expect(cellsOf(same)).toEqual({ size: [{ value: 7 }, 'same'] })
  })

  it('is never its record by a number it only had before', async () => {
    await put(desk, changed('joint', at.joint, 1, { joint_no: 'W05' }))
    await put(desk, changed('joint', at.joint, 2, { joint_no: 'W07' }))
    mark = await markOf(at.joint)
    const cells = { joint_no: val('W05'), size: val(7) }
    expect(await own(cells, ['joint_no', 'size'])).toMatchObject({
      ...{ is: 'moved', id: at.joint, canRenumber: true, canOpen: true, holders: [] },
    })
    const opened = await own(cells, ['joint_no', 'size'], { answer: { do: 'new' } })
    expect(opened.is).toBe('new')
  })

  it('says what was changed since, by both places a link was in, and by a text', async () => {
    await put(
      desk,
      changed('joint', at.joint, 1, {
        seals: {
          set: [
            { slot: 0, id: null },
            { slot: 1, id: at.k1 },
          ],
        },
      }),
    )
    const cells = { 'seals[0]': ref('K-2'), size: val(7) }
    expect(cellsOf(await own(cells, ['seals[0]', 'size']))).toEqual({
      'seals[0]': [{ value: at.k2 }, 'changed'],
      size: [{ value: 7 }, 'same'],
    })
    expect(cellsOf(await own({ 'seals[2]': ref('K-2') }, ['seals[2]']))).toEqual({
      'seals[2]': [{ value: at.k2 }, 'same'],
    })
  })

  it('counts one that was changed and put back as changed, and skips what is the same today', async () => {
    await put(desk, changed('joint', at.joint, 1, { size: 9 }))
    expect((await own({ size: val(9) }, ['size'])).is).toBe('same')
    await put(desk, changed('joint', at.joint, 2, { size: 4 }))
    expect(cellsOf(await own({ size: val(7) }, ['size']))).toEqual({
      size: [{ value: 7 }, 'changed'],
    })
  })

  it('counts a link that was moved as a change of the place it left', async () => {
    // one row with both places, as a list that is put in another order writes it
    await db.owner.query(
      `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, link_id,
                                  old_value, new_value, created_by)
       select account_id, project_id, operation_id, record_id, record_type, path, link_id, new_value,
              jsonb_set(new_value, '{position}', '1'), created_by
         from record_change where record_id = $1 and path = 'seals'`,
      [at.joint],
    )
    for (const path of ['seals[0]', 'seals[1]'])
      expect(cellsOf(await own({ [path]: ref('K-2') }, [path]))).toEqual({
        [path]: [{ value: at.k2 }, 'changed'],
      })
  })

  it('asks each row by the moment of its own file', async () => {
    const before = mark
    await put(desk, changed('joint', at.joint, 1, { size: 9 }))
    const later = await markOf(at.joint)
    const cells = { ...FILE, size: val(7) }
    const rows = [before, later].map((one, n) => ({
      ...{ row: n + 1, as: null, cells, own: { mark: one, touched: ['size'] } },
    }))
    const answers = await compared(desk, [], { rows }, { openMark })
    expect(answers.map(cellsOf)).toEqual([
      { size: [{ value: 7 }, 'changed'] },
      { size: [{ value: 7 }, 'same'] },
    ])
  })

  it('counts a text that came and went as a change of the place', async () => {
    const empty = { ...changed('joint', at.joint, 1, { size: null }), texts: { size: 'four' } }
    await put(desk, empty)
    mark = await markOf(at.joint)
    const other = { ...changed('joint', at.joint, 2, {}), texts: { size: 'about four' } }
    await put(desk, other)
    expect(cellsOf(await own({ size: val(7) }, ['size']))).toEqual({
      size: [{ value: 7 }, 'changed'],
    })
  })

  it('looks a touched piece up on the sheet of the record, not on the one of that name today', async () => {
    const [mine, sheet] = [randomUUID(), randomUUID()]
    await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-02' }, mine))
    await put(desk, changed('sheet', at.sheet, 1, { sheet_no: 'S-1A' }))
    await put(desk, row('sheet', { sheet_no: 'S-1' }, sheet))
    await put(desk, row('piece', { sheet: { id: sheet }, piece_no: 'P-02' }))
    const cells = { piece: ref('P-02') }
    expect(await own(cells, ['piece'])).toMatchObject({ is: 'moved', holders: [] })
    const answer = await own(cells, ['piece'], { answer: { do: 'renumber' } })
    expect(cellsOf(answer)).toEqual({ piece: [{ value: mine }, 'same'] })
  })

  it('names the links that were taken out of a list, and not one that came since', async () => {
    const third = randomUUID()
    await put(desk, row('paper', { paper_no: 'WP-3', owner: desk.at.us }, third))
    await put(desk, changed('joint', at.joint, 1, { papers: { add: [{ id: third }] } }))
    const answer = await own({ papers: ref('WP-1') }, ['papers'])
    expect(answer.is).toBe('same')
    expect(answer.takenOut).toEqual([
      {
        path: 'papers',
        links: [{ id: at.second, key: expect.stringContaining('WP-2') as string }],
      },
    ])
    expect((await own({}, [])).takenOut).toBeUndefined()
  })
})

describe('a touched number that is another one', () => {
  const W8 = { joint_no: val('W08') }

  it('is asked, and then does what the person said', async () => {
    const asked = await own({ ...W8, size: val(7) }, ['joint_no', 'size'])
    expect(asked).toMatchObject({ is: 'moved', id: at.joint, version: 1, holders: [] })
    const renumbered = await own({ ...W8, size: val(7) }, ['joint_no', 'size'], {
      answer: { do: 'renumber' },
    })
    expect(renumbered).toMatchObject({ is: 'differs', id: at.joint })
    expect(cellsOf(renumbered)).toEqual({
      joint_no: [{ value: 'W08' }, 'same'],
      size: [{ value: 7 }, 'same'],
    })
    const opened = await own(W8, ['joint_no'], { answer: { do: 'new' } })
    expect(opened).toMatchObject({
      ...{ is: 'new', similar: [] },
      links: { sheet: at.sheet, piece: at.piece, paper: at.paper, 'seals[0]': at.k1 },
    })
    expect(opened.links['papers']).toEqual([at.paper, at.second])
  })

  it('opens the copy on what the names meant when the file was taken out', async () => {
    await put(desk, changed('sheet', at.sheet, 1, { sheet_no: 'S-1A' }))
    await put(desk, changed('paper', at.paper, 1, { paper_no: 'WP-1A' }))
    await put(
      desk,
      row('sheet', { sheet_no: 'S-1' }),
      row('paper', { paper_no: 'WP-1', owner: desk.at.us }),
    )
    // and it had another paper itself since
    await put(desk, changed('joint', at.joint, 1, { paper: { id: at.second } }))
    const opened = await own(W8, ['joint_no'], { answer: { do: 'new' } })
    expect(opened).toMatchObject({ is: 'new', links: { sheet: at.sheet, paper: at.paper } })
  })

  it('offers nothing but the holder, where the person sees one', async () => {
    await put(desk, row('joint', joint('W08', { size: 1, kind: 'blue' }), at.twin))
    const cells = { ...W8, size: val(7) }
    for (const answer of [undefined, { do: 'renumber' }, { do: 'new' }] as const)
      expect(await own(cells, ['joint_no', 'size'], answer && { answer })).toMatchObject({
        ...{ is: 'moved', id: at.joint, canRenumber: false, canOpen: false },
        holders: [{ id: at.twin, version: 1 }],
      })
    const other = await own(cells, ['joint_no', 'size'], { answer: { do: 'other', id: at.twin } })
    expect(other).toMatchObject({ is: 'differs', id: at.twin })
    // the file has shown nothing of that one
    expect(cellsOf(other)).toEqual({ size: [{ value: 7 }, 'unknown'] })
    const none = { answer: { do: 'other', id: randomUUID() } } as const
    expect((await own(cells, ['joint_no', 'size'], none)).is).toBe('moved')
  })

  it('is not renumbered by whoever may not write the number, nor to none', async () => {
    const who = await db.person(desk.at, ['renamed_by_others'])
    const shut = { ...desk, who }
    const no = { canRenumber: false }
    expect(await own(W8, ['joint_no'], { desk: shut })).toMatchObject({ is: 'moved', ...no })
    const forced = { desk: shut, answer: { do: 'renumber' } } as const
    expect((await own(W8, ['joint_no'], forced)).is).toBe('moved')
    expect(await own({ piece: val(null) }, ['piece'])).toMatchObject({ is: 'moved', ...no })
  })
})

describe('a mark that is not known', () => {
  it('is answered the same to the letter, whatever the reason', async () => {
    const theirs = randomUUID()
    await put(desk, row('joint', joint('W20', { firm: desk.at.them }), theirs))
    await put(desk, row('joint', joint('W21', { firm: desk.at.us }), at.twin))
    const [hidden, gone] = [await markOf(theirs), await markOf(at.twin)]
    await put(desk, erased('joint', at.twin, 1))
    const near = { ...desk, who: await db.person(desk.at, ['own_loader'], desk.at.us) }
    const elsewhere = await db.project()
    const stranger = { db, at: elsewhere, who: await db.person(elsewhere, ['loader']) }
    const far = randomUUID()
    await put(stranger, row('sheet', { sheet_no: 'S-9' }, far))
    const marks = [hidden, gone, `${randomUUID()}:5`, `${far}:1`, `${at.sheet}:1`, 'broken', '']
    for (const no of ['W33', 'W01', 'W21']) {
      const all = Object.keys(FILE)
      const answers = []
      for (const one of marks)
        answers.push(await own({ joint_no: val(no), size: val(7) }, all, { mark: one, desk: near }))
      expect(new Set(answers.map((one) => JSON.stringify(one))).size).toBe(1)
      expect(answers[0]?.lost).toBe(true)
    }
  })

  it('is beside the record of its number of today, with nothing sure', async () => {
    const answer = await own({ size: val(7), kind: val('blue') }, ['size'], { mark: 'broken' })
    expect(answer).toMatchObject({ is: 'differs', id: at.joint, lost: true })
    expect(cellsOf(answer)).toEqual({ size: [{ value: 7 }, 'unknown'] })
    await put(desk, changed('joint', at.joint, 1, { joint_no: 'W02' }))
    expect(await own({}, ['size'], { mark: 'broken' })).toMatchObject({ is: 'new', lost: true })
  })
})

it('gives no right: a field that is hidden is none, and a link nobody tells of is not sure', async () => {
  const blind = { ...desk, who: await db.person(desk.at, ['opener']) }
  expect((await own({ outcome: val('x') }, ['outcome'], { desk: blind })).is).toBe('refused')
  const helper = { ...desk, who: await db.person(desk.at, ['own_loader'], desk.at.us) }
  const theirs = randomUUID()
  await put(desk, row('paper', { paper_no: 'WP-7', owner: desk.at.them }, theirs))
  await put(desk, changed('joint', at.joint, 1, { papers: { add: [{ id: theirs }] } }))
  const third = row('paper', { paper_no: 'WP-3', owner: desk.at.us })
  await put(desk, third)
  const answer = await own({ papers: ref('WP-3') }, ['papers'], { desk: helper })
  expect(JSON.stringify(answer)).not.toContain(theirs)
  expect(answer).toMatchObject({
    cells: [{ path: 'papers', changedSince: true, sinceUnknown: true }],
  })
})
