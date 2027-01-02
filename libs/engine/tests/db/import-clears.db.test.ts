// A value that was deleted in a file which was taken out of the table and comes back (decision 0035 §6, 249).
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { CompareAnswer, ImportRow } from '../../src/index.ts'
import { change } from '../support.ts'
import { COMPARE_DEFINITION, compared, put, ref, val } from './compare-world.ts'
import type { Cells, Desk } from './compare-world.ts'
import { againOf, lastSeqs, openMark, sourceOf, undone, uploaded } from './own-world.ts'
import { changed, openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const share = { label, type: 'number' }
const DEFINITION: JsonObject = change(
  COMPARE_DEFINITION,
  {
    at: ['record_types', 'joint', 'fields', 'papers'],
    set: { label, type: 'link', to: 'paper', many: true },
  },
  // the share of a joint follows its size
  { at: ['record_types', 'joint', 'fields', 'share'], set: share },
  {
    at: ['record_types', 'joint', 'fields', 'share_rule'],
    set: { label, type: 'text', editable_by: [] },
  },
  {
    at: ['record_types', 'norm'],
    set: {
      ...{ label, module: 'jobs', key: ['norm_no'] },
      fields: { norm_no: { label, type: 'text', required: true }, size: share, share },
    },
  },
  {
    at: ['rules'],
    set: [
      {
        ...{ id: 'joint_share', module: 'jobs', label, record_type: 'joint' },
        on: ['create', 'update:size'],
        lookup: { table: 'norm', prefer: 'highest', match: ['size'] },
        do: [{ set: 'share', to: 'lookup.share', row: { share_rule: 'norm_no' } }],
      },
    ],
  },
)
let db: WriteDatabase
let desk: Desk
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())

const at = { sheet: '', piece: '', paper: '', second: '', seal: '', joint: '' }
const SOURCE = sourceOf('file')
let mark = ''
const FILE: Cells = {
  ...{ sheet: ref('S-1'), piece: ref('P-01'), joint_no: val('W14'), kind: val('red') },
  ...{ size: val(4), paper: ref('WP-1'), papers: ref('WP-1; WP-2'), 'seals[0]': ref('K-1') },
}
beforeEach(async () => {
  const project = await db.project()
  desk = { db, at: project, who: await db.person(project, ['loader']) }
  for (const name of Object.keys(at) as (keyof typeof at)[]) at[name] = randomUUID()
  await put(
    desk,
    row('sheet', { sheet_no: 'S-1' }, at.sheet),
    row('paper', { paper_no: 'WP-1', owner: project.us }, at.paper),
    row('paper', { paper_no: 'WP-2', owner: project.us }, at.second),
    row('seal', { seal_no: 'K-1', owner: project.us }, at.seal),
  )
  await put(desk, row('piece', { sheet: { id: at.sheet }, piece_no: 'P-01' }, at.piece))
  await put(
    desk,
    row(
      'joint',
      {
        ...{ sheet: { id: at.sheet }, piece: { id: at.piece }, joint_no: 'W14', kind: 'red' },
        ...{ size: 4, firm: project.us, paper: { id: at.paper } },
        papers: { add: [{ id: at.paper }, { id: at.second }] },
        seals: { set: [{ slot: 0, id: at.seal }] },
      },
      at.joint,
    ),
  )
  mark = `${at.joint}:${String((await lastSeqs(db, [at.joint])).get(at.joint))}`
})

/** The file with these values deleted, and `more` written into it. */
const back = async (clears: readonly string[], more: Cells = {}): Promise<CompareAnswer> => {
  const cells = Object.fromEntries(
    Object.entries({ ...FILE, ...more }).filter(([path]) => !clears.includes(path)),
  )
  const touched = [...clears, ...Object.keys(more)]
  const places = (await againOf(desk, SOURCE, mark, Object.keys(FILE))).filter(
    (path) => !touched.includes(path),
  )
  const own = { mark, touched: [...touched, ...places], again: places, clears }
  const rows = [{ row: 4, as: null, cells, own }]
  const [answer] = await compared(desk, [], { rows, fileSource: SOURCE }, { openMark })
  if (answer === undefined) throw new Error('no answer')
  return answer
}
const clearsOf = (answer: CompareAnswer): readonly object[] =>
  answer.is === 'differs' ? (answer.clears ?? []) : []
const look = async (): Promise<{ version: number; data: JsonObject; links: string[] }> => {
  const { rows } = await db.owner.query<{ version: number; data: JsonObject; links: string[] }>(
    `select r.version, r.data, array(select l.field from record_link l
                                      where l.from_id = r.id and l.deleted_at is null order by 1)::text[] as links
       from record r where r.id = $1`,
    [at.joint],
  )
  const [one] = rows
  if (one === undefined) throw new Error('no record')
  return one
}
const emptying = async (
  clears: readonly string[],
  changes: JsonObject = {},
): Promise<ImportRow> => ({
  ...{ op: 'update', id: at.joint, type: 'joint', row: 4, changes, clears },
  version: (await look()).version,
})

describe('a deleted value', () => {
  it('is told beside what stands in the program, and is no changed cell', async () => {
    const answer = await back(['size', 'paper', 'papers', 'seals[0]'])
    expect(answer).toMatchObject({ is: 'differs', cells: [], locked: [] })
    expect(answer.notCleared).toBeUndefined()
    expect(clearsOf(answer)).toMatchObject([
      { path: 'size', now: { value: 4 }, changedSince: false, approval: null },
      { path: 'paper', now: { value: at.paper } },
      { path: 'papers' },
      { path: 'seals[0]', now: { value: at.seal } },
    ])
  })
  it('goes with the upload, and comes back when that is undone', async () => {
    const before = await look()
    const all = ['size', 'paper', 'papers', 'seals[0]']
    const run = await uploaded(desk, SOURCE, [await emptying(all, { kind: 'blue' })])
    const after = await look()
    expect(after.data['size']).toBeUndefined()
    expect(after).toMatchObject({ data: { kind: 'blue' }, links: ['piece', 'sheet'] })
    await undone(desk, run)
    expect(await look()).toMatchObject({ data: before.data, links: before.links })
  })
  it('says nothing where nothing stands by now, also the second time', async () => {
    await uploaded(desk, SOURCE, [await emptying(['size'])])
    expect(await back(['size'])).toMatchObject({ is: 'same' })
  })
  it('that the file has again is a difference once more, asked about or sure', async () => {
    await uploaded(desk, SOURCE, [await emptying(['size'])])
    expect(await back([])).toMatchObject({
      cells: [{ path: 'size', now: null, next: { value: 4 }, changedSince: true, isAgain: true }],
    })
    expect(await back([], { size: val(6) })).toMatchObject({
      cells: [{ path: 'size', now: null, next: { value: 6 }, changedSince: false }],
    })
  })
  it('that somebody has changed since says so', async () => {
    await put(desk, changed('joint', at.joint, (await look()).version, { size: 9 }))
    expect(clearsOf(await back(['size']))).toMatchObject([
      { path: 'size', now: { value: 9 }, changedSince: true },
    ])
  })
})

it('stays where it may not be empty, and the reason is told', async () => {
  const answer = await back(['size', 'kind'])
  expect(answer.notCleared).toEqual([{ path: 'kind', why: 'required' }])
  expect(clearsOf(answer)).toMatchObject([{ path: 'size' }])
  const firm = await back(['firm'])
  expect(firm).toMatchObject({ is: 'same', notCleared: [{ path: 'firm', why: 'party' }] })
})

it('says of a value a rule writes that it may be filled in again', async () => {
  await put(desk, changed('joint', at.joint, (await look()).version, { share: 10 }))
  expect(clearsOf(await back(['size', 'share']))).toMatchObject([
    expect.not.objectContaining({ isOfRule: true }),
    { path: 'share', now: { value: 10 }, isOfRule: true },
  ])
})

it('stays where a link stands that the person is not told of, and nothing of it is said', async () => {
  const theirs = randomUUID()
  await put(desk, row('paper', { paper_no: 'WP-9', owner: desk.at.them }, theirs))
  await put(
    desk,
    changed('joint', at.joint, (await look()).version, { papers: { add: [{ id: theirs }] } }),
  )
  desk = { ...desk, who: await db.person(desk.at, ['own_loader']) }
  const before = await look()
  const answer = await back(['papers', 'size'])
  expect(answer.notCleared).toEqual([{ path: 'papers', why: 'hidden' }])
  expect(clearsOf(answer)).toMatchObject([{ path: 'size' }])
  expect(JSON.stringify(answer)).not.toContain(theirs)
  await expect(uploaded(desk, SOURCE, [await emptying(['papers'])])).rejects.toThrow(
    '"code":"validation_failed"',
  )
  expect(await look()).toEqual(before)
})

it('is taken only from a file of this table, and never with a value for the same place', async () => {
  const before = await look()
  const refused = '"code":"validation_failed"'
  await expect(uploaded(desk, null, [await emptying(['size'])])).rejects.toThrow(refused)
  for (const clears of [['firm'], ['kind'], ['joint_no'], ['size', 'sheet']])
    await expect(uploaded(desk, SOURCE, [await emptying(clears)])).rejects.toThrow(refused)
  await expect(uploaded(desk, SOURCE, [await emptying(['size'], { size: 5 })])).rejects.toThrow(
    refused,
  )
  expect(await look()).toEqual(before)
})

it('deletes nothing the person did not choose, whatever else the row writes', async () => {
  const PLACES = ['size', 'paper', 'papers', 'seals[0]'] as const
  const there = async (): Promise<readonly string[]> => {
    const { data, links } = await look()
    return PLACES.filter((path) =>
      path === 'size' ? data['size'] !== undefined : links.includes(path.replace('[0]', '')),
    )
  }
  // every choice there is, each undone before the next one
  for (let choice = 1; choice < 2 ** PLACES.length; choice += 1) {
    const chosen = PLACES.filter((_, n) => (choice >> n) % 2 === 1)
    const kind = choice % 2 === 0 ? { kind: 'blue' } : {}
    const run = await uploaded(desk, SOURCE, [await emptying(chosen, kind)])
    expect(await there()).toEqual(PLACES.filter((path) => !chosen.includes(path)))
    await undone(desk, run)
    expect(await there()).toEqual(PLACES)
  }
})
