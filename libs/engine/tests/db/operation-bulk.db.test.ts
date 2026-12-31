// "Son işlemler" (decisions 0029 §6, 0034 §9): the operations on many records alone, and what is told of an upload.
// That a page of them is what is left of the whole list is asked in every way the list is.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { askOperations, findOperation, LIMITS } from '../../src/access/operation-list.ts'
import type { Limits, OperationPage } from '../../src/access/operation-list.ts'
import { compileRecords, tellOperations } from '../../src/index.ts'
import type { Access } from '../../src/index.ts'
import type { ImportRunsOf, ImportRunView } from '../../src/records/import/contract.ts'
import type { ToldOperation } from '../../src/records/read/operations.ts'
import { access, FILTER_DEFINITION } from './definition.ts'
import { addOperations } from './operations.ts'
import type { TestOperation } from './operations.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

let projects = 0
const idAt = (n: number): string =>
  `0190b000-${String(projects).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`

interface Place {
  readonly world: World
  readonly us: string
  readonly ours: TestRecord
  readonly theirs: TestRecord
}
async function project(): Promise<Place> {
  projects += 1
  const [us, them] = [randomUUID(), randomUUID()]
  const world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  const [ours, theirs] = [record('job', { party: us }), record('job', { party: them })]
  await db.add(world, [ours, theirs])
  return { world, us, ours, theirs }
}

const MODELS = compileRecords(FILTER_DEFINITION)
const ALL = access(['all'], { partyId: null })

/** 1 edit, 2 many, 3 import, 4 rules; 5 to 8 undo them; 9 and 10 are theirs alone; 11 undoes the undoing of 2. */
const every = ({ ours, theirs }: Place): readonly TestOperation[] => [
  { id: idAt(1), kind: 'edit', changes: [ours] },
  { id: idAt(2), kind: 'bulk_edit', changes: [ours, theirs] },
  { id: idAt(3), kind: 'import', changes: [ours, theirs] },
  { id: idAt(4), kind: 'rule_apply', changes: [ours, theirs] },
  ...[1, 2, 3, 4].map((n) => ({
    ...{ id: idAt(n + 4), kind: 'revert', changes: [ours], reverts: idAt(n) },
  })),
  { id: idAt(9), kind: 'bulk_edit', changes: [theirs] },
  { id: idAt(10), kind: 'membership', changes: [] },
  { id: idAt(12), kind: 'edit', changes: [ours] },
]

const WAYS: readonly (readonly [string, Limits])[] = [
  ['as it is asked', LIMITS],
  ['one by one, then fetched', { ...LIMITS, oneByOne: 2 }],
  ['few changes one by one', { ...LIMITS, changes: 5 }],
  ['all fetched', { ...LIMITS, changes: 0 }],
  ['all walked', { ...LIMITS, changes: 0, fetched: { records: -1, changes: 0 } }],
]

describe('the operations on many records', () => {
  it.each(WAYS)('are those and their undoing, whoever asks: %s', async (_way, limits) => {
    const place = await project()
    const { world, us } = place
    await addOperations(db.owner, world, every(place))
    const ask = (who: Access, page: OperationPage): Promise<readonly [string, number][]> =>
      db.inScope(world, async (tx) => {
        const viewer = { access: who, people: 'owner' as const, userId: world.userId }
        const found = await askOperations(tx, viewer, page, world, limits)
        return found.map(({ id, records }) => [id, records])
      })
    const near = access(['near'], { partyId: us })
    const theirs = [8, 7, 6].map((n) => [idAt(n), 1])
    const expected = {
      near: [...theirs, ...[4, 3, 2].map((n) => [idAt(n), 1])],
      all: [[idAt(9), 1], ...theirs, ...[4, 3, 2].map((n) => [idAt(n), 2])],
    }
    expect(await ask(near, { limit: 50, bulk: true })).toEqual(expected.near)
    expect(await ask(ALL, { limit: 50, bulk: true })).toEqual(expected.all)
    // page by page it is the same
    const first = await ask(near, { limit: 2, bulk: true })
    const second = await ask(near, { limit: 9, bulk: true, before: first.at(-1)?.[0] })
    expect([...first, ...second]).toEqual(expected.near)
    // and without the word nothing is left out
    expect(await ask(ALL, { limit: 50 })).toHaveLength(11)
  })
})

describe('an import', () => {
  it('is never called undone for having a revert, nor offered to be undone like others', async () => {
    const place = await project()
    const { world } = place
    await addOperations(db.owner, world, every(place))
    const viewer = { access: ALL, people: null, userId: world.userId }
    const { listed, found } = await db.inScope(world, async (tx) => ({
      listed: await askOperations(tx, viewer, { limit: 50, bulk: true }, world, LIMITS),
      found: await Promise.all([3, 7, 2, 6].map((n) => findOperation(tx, viewer, idAt(n), world))),
    }))
    const states = Object.fromEntries(listed.map((o) => [o.id, [o.state, o.canRevert]]))
    expect([states[idAt(3)], states[idAt(7)]]).toEqual([
      ['not_revertible', false],
      ['not_revertible', false],
    ])
    expect([states[idAt(2)]?.[0], states[idAt(6)]?.[0]]).toEqual(['reverted', 'open'])
    expect(found.map((one) => one?.state)).toEqual([
      ...['not_revertible', 'not_revertible', 'reverted', 'open'],
    ])
  })

  const RUN: ImportRunView = {
    ...{ id: randomUUID(), type: 'job', status: 'undoing', isStale: true },
    ...{
      lastPart: 3,
      nextUndo: 2,
      planned: 91237,
      opened: 70411,
      changed: 20826,
      refused: 7,
      texts: 3,
    },
    ...{ fileName: 'uydurma.xlsx', fileHash: 'abc', canResume: false, canUndo: true },
  }
  async function told(
    who: Access,
    place: Place,
    run: ImportRunView,
  ): Promise<readonly [ToldOperation | undefined, readonly (readonly string[])[]]> {
    const asked: (readonly string[])[] = []
    const runsOf: ImportRunsOf = (_tx, _reader, ids) => {
      asked.push(ids)
      return Promise.resolve(new Map([[idAt(3), run]]))
    }
    const { world } = place
    const reader = { access: who, models: MODELS, userId: world.userId, at: world }
    const all = await db.inScope(world, (tx) =>
      tellOperations(tx, reader, null, { limit: 50, bulk: true }, runsOf),
    )
    expect(all.filter((one) => one.import !== null).map(({ id }) => id)).toEqual([idAt(3)])
    return [all.find(({ id }) => id === idAt(3)), asked]
  }

  it('tells how far its upload is, asked once for the page', async () => {
    const place = await project()
    await addOperations(db.owner, place.world, every(place))
    const [one, asked] = await told(ALL, place, RUN)
    expect(asked).toEqual([[idAt(3)]])
    expect(one?.import).toEqual({
      ...{ id: RUN.id, type: 'job', status: 'undoing', isStale: true },
      ...{ canResume: false, canUndo: true, fileName: 'uydurma.xlsx' },
      counts: { planned: 91237, opened: 70411, changed: 20826, refused: 7, texts: 3 },
    })
  })

  it('does not tell the size of the file to whoever is not told its name', async () => {
    const place = await project()
    await addOperations(db.owner, place.world, every(place))
    const near = access(['near'], { partyId: place.us })
    const [one] = await told(near, place, { ...RUN, fileName: null, fileHash: null })
    expect(one).toMatchObject({ records: 1, import: { fileName: null, counts: null } })
    expect(JSON.stringify(one)).not.toMatch(/91237|70411|20826|abc/u)
  })
})
