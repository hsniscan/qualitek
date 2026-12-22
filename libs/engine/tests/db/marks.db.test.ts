// The column of the marks belongs to the filter it was made by (decision 0014 §1): a row of a list carries that of the
// list and those of its links side by side, and one read with the wrong filter would show more than it should.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import { createProjector, rowFilter } from '../../src/index.ts'
import type { Access, Grant, RecordGrant, RowFilter } from '../../src/index.ts'
import { access } from './definition.ts'
import { openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
let world: World
let us: Access
let them: Access
let ours: TestRecord
let theirs: TestRecord
let gone: TestRecord
let doc: TestRecord

beforeAll(async () => {
  db = await openTestDatabase()
  const [a, b] = [randomUUID(), randomUUID()]
  world = await db.project([a, b].map((id) => ({ id, kind: 'subcontractor' })))
  us = access(['near'], { partyId: a })
  them = access(['near'], { partyId: b })
  ours = record('job', { party: a, data: { note: 'ours' } })
  theirs = record('job', { party: b, data: { note: 'theirs' } })
  gone = record('job', { party: a, deleted: true })
  doc = record('doc', { party: a })
  await db.add(world, [ours, theirs, gone, doc])
})
afterAll(() => db.close())

const grantOf = (who: Access, type: string): RecordGrant<'read'> => {
  const grant = who.record(type, 'read')
  if (grant === null) throw new Error('no grant')
  return grant
}
const marksFrom = async (filter: RowFilter, { id }: TestRecord): Promise<unknown> => {
  const query = sql`select ${filter.marks('r')} as marks from record r where r.id = ${id}::uuid`
  const rows = await db.inScope(world, (tx) => rowsOf<{ marks: unknown }>(tx, query))
  expect(rows).toHaveLength(1)
  return rows[0]?.marks
}

describe('the marks of another filter', () => {
  const others: readonly (readonly [string, () => Grant, () => TestRecord])[] = [
    ['of another person', () => grantOf(them, 'job'), () => theirs],
    ['of another type', () => grantOf(us, 'call'), () => theirs],
    ['of another type, on a row it covers', () => grantOf(us, 'doc'), () => doc],
    ['for another action', () => us.record('job', 'export') as Grant, () => ours],
    ['for the target of a link', () => us.reference('job') as Grant, () => ours],
    ['of the same grant, asked for another place of the row', () => grantOf(us, 'job'), () => ours],
  ]
  it.each(others)('%s are an error, not an answer', async (_name, other, row) => {
    const grant = grantOf(us, 'job')
    const filter = rowFilter(grant, world)
    const marks = await marksFrom(rowFilter(other(), world), row())
    expect(() => filter.marksOf(marks)).toThrow('not the marks of this filter')
  })

  it('its own show the row, and hide the row of somebody else', async () => {
    const grant = grantOf(us, 'job')
    const filter = rowFilter(grant, world)
    const project = createProjector(us, grant)
    const given = async ({ id, key, data, ...r }: TestRecord): Promise<unknown> =>
      project(
        { id, key, version: 1, values: data },
        filter.marksOf(await marksFrom(filter, { id, key, data, ...r })),
      )
    expect(await given(ours)).toMatchObject({ id: ours.id, values: { note: 'ours' } })
    expect(await given(theirs)).toBeNull()
  })
})

describe('a row that is deleted or of another type', () => {
  it.each([
    ['who sees all of them', () => access(['all'], { partyId: null })],
    ['the owner of the account', () => access([], { accountOwner: true, isMember: false })],
    ['a narrow role', () => us],
    ['a narrow role beside a wide one', () => access(['near', 'all'])],
  ])('is covered by no permit of %s', async (_name, who) => {
    const grant = grantOf(who(), 'job')
    const filter = rowFilter(grant, world)
    const nothing = grant.permits.map(() => false)
    for (const row of [gone, doc])
      expect(filter.marksOf(await marksFrom(filter, row)).of(grant)).toEqual(nothing)
    const covered = filter.marksOf(await marksFrom(filter, ours)).of(grant)
    expect(covered.some((mark) => mark !== false)).toBe(true)
  })
})
