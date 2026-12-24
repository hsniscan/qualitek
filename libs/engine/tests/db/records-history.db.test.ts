// The history of a record as a company is told of it that did not always have it (decision 0019 §7, §8): people and
// parties stand in it as names, and those of another company as somebody else, wherever they are named. Which changes
// are told is in operation-random.db.test.ts.
import { afterAll, beforeAll, expect, it } from 'vitest'
import { readHistory } from '../../src/index.ts'
import type { PastChange, RecordHistory } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import { changed, openWriteDatabase, opening, refusalsOf, row } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
  at = await db.project()
  boss = await db.person(at, ['opener'])
})
afterAll(() => db.close())

async function did(rows: readonly RequestRow[], who = boss): Promise<void> {
  expect(refusalsOf(await db.write(at, who, opening(rows)))).toEqual([])
}
async function historyFor(who: Writer, type: string, id: string): Promise<RecordHistory> {
  const told = await db.write(at, who, async (tx, writer) => {
    const grant = writer.access.record(type, 'read')
    return grant === null ? null : readHistory(tx, writer, grant, id, { limit: 50 })
  })
  if (told === null || told === 'unknown_page') throw new Error('no history')
  return told
}
const valuesAt = ({ operations }: RecordHistory, path: string): readonly unknown[] =>
  operations
    .flatMap(({ changes }) => changes)
    .filter((change: PastChange) => change.path === path)
    .map((change) => [change.old, change.new])

it('names no person and no party of the company that had it before', async () => {
  const near = await db.person(at, ['near_opener'], at.us)
  const rival = await db.person(at, ['near_opener'], at.them)
  const thing = row('thing', { mark: 'M', maker: at.them })
  await did([thing])
  await did(
    [
      changed('thing', thing.id, 1, {
        weight: 1,
        readings: { add: [{ point: 'a', who: rival.userId }] },
      }),
    ],
    rival,
  )
  await did([changed('thing', thing.id, 2, { maker: at.us })])
  const other = { other: true }
  const told = await historyFor(near, 'thing', thing.id)
  expect(valuesAt(told, 'maker')[0]).toEqual([other, { id: at.us, name: 'us' }])
  expect(valuesAt(told, 'readings.who')).toEqual([[null, other]])
  expect(told.operations.map(({ actor }) => actor)).toContainEqual(other)
  const text = JSON.stringify(told)
  for (const secret of [rival.userId, at.them, 'th|em']) expect(text).not.toContain(secret)
  // whoever sees the records of all of them is told who it was
  const all = await historyFor(await db.person(at, ['opener'], null), 'thing', thing.id)
  expect(valuesAt(all, 'maker')[0]).toEqual([
    { id: at.them, name: 'th|em' },
    { id: at.us, name: 'us' },
  ])
  expect(valuesAt(all, 'readings.who')).toEqual([[null, { id: rival.userId, name: 'Test' }]])
})
