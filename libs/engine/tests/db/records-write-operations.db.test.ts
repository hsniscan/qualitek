// What the list of operations tells of changes, deletions and returns the writer wrote (decision 0019 §5, §8): whom, and
// of how many records. The rules of the list itself are tested in operation-*.db.test.ts, with rows made by hand.
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { listOperations } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  restored,
  row,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'
import { NO_DOUBTS } from '../support.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

const write = async (...rows: readonly RequestRow[]): Promise<string> => {
  const { refused, operationId } = writtenOf(await db.write(at, boss, opening(rows)))
  expect(refused).toEqual([])
  if (operationId === null) throw new Error('nothing was written')
  return operationId
}
/** Of the operations the person is told of: how many records each is about. */
const listed = async (who: Writer): Promise<ReadonlyMap<string, number>> =>
  db.write(at, who, async (tx, { access, userId, at: project }) => {
    const all = await listOperations(
      tx,
      { access, models: NO_DOUBTS, userId, people: null },
      { limit: 50 },
      project,
    )
    return new Map(all.map(({ id, records }) => [id, records]))
  })

it('a change is told to whoever sees the record and the field; what only follows is not counted', async () => {
  const [box, thing] = [row('box', { box_no: 'B', holder: at.them }), row('thing', { mark: 'M' })]
  await write(box, { ...thing, values: { mark: 'M', maker: at.us, box: { id: box.id } } })
  const near = await db.person(at, ['near_opener'])
  const renamed = await write(changed('box', box.id, 1, { box_no: 'C' }))
  const noted = await write(changed('thing', thing.id, 1, { remark: 'x' }))
  const both = await write(
    changed('box', box.id, 2, { box_no: 'D' }),
    changed('thing', thing.id, 2, { weight: 1 }),
  )
  const [all, ours] = [await listed(boss), await listed(near)]
  expect([renamed, noted, both].map((id) => all.get(id))).toEqual([1, 1, 2])
  // the thing has another number since, and nobody has touched it
  expect([renamed, noted, both].map((id) => ours.get(id))).toEqual([undefined, 1, 1])
  const blind = await listed(await db.person(at, ['blind_opener']))
  expect([noted, both].map((id) => blind.get(id))).toEqual([undefined, 2])
})

it('a deletion and a return are told to whoever may delete the record, there or not', async () => {
  const [ours, theirs] = [
    row('thing', { mark: 'A', maker: at.us }),
    row('thing', { mark: 'B', maker: at.them }),
  ]
  await write(ours, theirs)
  const gone = await write(erased('thing', ours.id, 1), erased('thing', theirs.id, 1))
  const [near, onlooker] = [await db.person(at, ['near_opener']), await db.person(at, ['onlooker'])]
  const told = async (id: string): Promise<readonly (number | undefined)[]> =>
    Promise.all([boss, near, onlooker].map(async (who) => (await listed(who)).get(id)))
  // who reads things and deletes none is not told that there was one
  expect(await told(gone)).toEqual([2, 1, undefined])
  const back = await write(restored('thing', ours.id))
  expect(await told(gone)).toEqual([2, 1, expect.anything()])
  expect((await told(back)).slice(0, 2)).toEqual([1, 1])
})
