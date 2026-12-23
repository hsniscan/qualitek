// The one way to read rows of records with their marks (decision 0019 §7). The projection asks once more, so what comes
// out here too much would be in no answer; it is asked of these functions themselves all the same.
import { randomUUID } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { markedRows, markedTargets } from '../../src/access/marked-rows.ts'
import { access } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

it('gives no row the grant does not cover, whatever was asked for', async () => {
  const [us, them] = [randomUUID(), randomUUID()]
  const world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  const [ours, theirs, gone, other] = [
    record('job', { party: us }),
    record('job', { party: them }),
    record('job', { party: us, deleted: true }),
    record('doc', { party: us }),
  ]
  await db.add(world, [ours, theirs, gone, other])
  const grant = access(['near'], { partyId: us }).record('job', 'read')
  if (grant === null) throw new Error('no grant')
  const ids = [ours, theirs, gone, other].map(({ id }) => id)
  const rows = await db.inScope(world, (tx) =>
    // a column the caller names like that of the marks does not take its place
    markedRows<{ id: string }, 'read'>(
      tx,
      grant,
      { ids, columns: sql`r.id, 'x' as _marks` },
      world,
    ),
  )
  expect(rows.map(({ row, marks }) => [row.id, marks.id])).toEqual([[ours.id, ours.id]])
})

it('marks a target once for every row that points to it, and none without a grant for its type', async () => {
  const [us, them] = [randomUUID(), randomUUID()]
  const world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  const jobs = [1, 2, 3].map(() => record('job', { party: us }))
  const [shared, doc] = [record('person', { party: us }), record('doc', { party: us })]
  const [first] = jobs
  if (first === undefined) throw new Error('no job')
  await db.add(
    world,
    [...jobs, shared, doc],
    [...jobs.map((job) => link(job, 'crew', shared)), link(first, 'doc', doc)],
  )
  const people = access(['near'], { partyId: us }).reference('person')
  if (people === null) throw new Error('no grant')
  const asked = { from: jobs.map(({ id }) => id), fields: ['crew', 'doc'], columns: sql`l.field` }
  const rows = await db.inScope(world, (tx) =>
    markedTargets<{ field: string }, 'read'>(tx, new Map([['person', people]]), asked, world),
  )
  const marked = rows.map(({ row, marks }) => [row.field, row.target_id, marks?.id ?? null])
  expect(marked.filter(([field]) => field === 'crew')).toEqual(
    jobs.map(() => ['crew', shared.id, shared.id]),
  )
  expect(marked.filter(([field]) => field === 'doc')).toEqual([['doc', doc.id, null]])
})
