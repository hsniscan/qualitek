// The one function that writes whose a record is, and the query that finds a record it did not write (decision 0014 §8,
// rule 4).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import {
  compileAccess,
  creatingParty,
  findPartyMismatches,
  writePartyColumns,
} from '../../src/index.ts'
import { COMPILED } from './definition.ts'
import { openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

let world: World
let one: string
let two: string
beforeEach(async () => {
  ;[one, two] = [randomUUID(), randomUUID()]
  world = await db.project([one, two].map((id) => ({ id, kind: 'subcontractor' })))
})

const write = (...records: readonly TestRecord[]): Promise<void> =>
  db.inScope(world, (tx) =>
    writePartyColumns(
      tx,
      world,
      COMPILED,
      records.map(({ id }) => id),
    ),
  )
const mismatches = (): Promise<readonly string[]> =>
  db.inScope(world, async (tx) =>
    (await findPartyMismatches(tx, world, COMPILED)).map(({ id }) => id),
  )
const columns = async ({ id }: TestRecord): Promise<unknown> =>
  (
    await db.owner.query(
      'select party_id, second_party_id, created_party_id from record where id = $1',
      [id],
    )
  ).rows[0]

describe('writePartyColumns', () => {
  it('copies the two party fields of the type out of the data, and empties what has none', async () => {
    const call = record('call', { data: { sender: one, receiver: two }, created: two })
    const emptied = record('call', {
      data: { sender: one, receiver: null },
      party: two,
      second: two,
    })
    // a job has one party field; what stands under the name of another type's does not count
    const job = record('job', { data: { owner: two, receiver: one }, second: one })
    const card = record('card', { data: { owner: one }, party: one })
    const untouched = record('call', { data: { sender: one } })
    await db.add(world, [call, emptied, job, card, untouched])
    await write(call, emptied, job, card)
    const row = (
      party: string | null,
      second: string | null,
      created: string | null = null,
    ): object => ({
      ...{ party_id: party, second_party_id: second, created_party_id: created },
    })
    expect(await columns(call)).toEqual(row(one, two, two))
    expect(await columns(emptied)).toEqual(row(one, null))
    expect(await columns(job)).toEqual(row(two, null))
    expect(await columns(card)).toEqual(row(null, null))
    expect(await columns(untouched)).toEqual(row(null, null))
    expect(await mismatches()).toEqual([untouched.id])
  })

  it('leaves a row alone whose columns are right', async () => {
    const call = record('call', { data: { sender: one, receiver: two } })
    await db.add(world, [call])
    const place = async (): Promise<unknown> =>
      (await db.owner.query('select ctid::text from record where id = $1', [call.id])).rows[0]
    const before = await place()
    await write(call)
    const after = await place()
    expect(after).not.toEqual(before)
    await write(call)
    expect(await place()).toEqual(after)
    await write()
  })

  it.each([
    ['no id at all', () => 'somebody', '22P02'],
    ['a party that is not in the project', () => randomUUID(), '23503'],
  ])('%s: the transaction ends', async (_name, party, code) => {
    const call = record('call', { data: { sender: one, receiver: party() } })
    await db.add(world, [call])
    await expect(write(call)).rejects.toMatchObject({ code })
    expect(await columns(call)).toMatchObject({ party_id: null, second_party_id: null })
  })
})

describe('findPartyMismatches', () => {
  it('finds what was written past the function, in a deleted record and in broken data too', async () => {
    const right = record('call', { data: { sender: one, receiver: two }, party: one, second: two })
    const upper = record('call', { data: { sender: one.toUpperCase() }, party: one })
    const second = record('call', { data: { sender: one, receiver: one }, party: one, second: two })
    const deleted = record('job', { data: { owner: one }, deleted: true })
    const broken = record('job', { data: { owner: 'somebody' }, party: one })
    const without = record('card', { party: one })
    const unknown = record('left_over', { party: one })
    await db.add(world, [right, upper, second, deleted, broken, without, unknown])
    const found = [second, deleted, broken, without, unknown].map(({ id }) => id)
    expect(await mismatches()).toEqual(found.sort())
    const other = await db.project([])
    expect(await db.inScope(other, (tx) => findPartyMismatches(tx, other, COMPILED))).toEqual([])
    const some = await db.inScope(world, (tx) => findPartyMismatches(tx, world, COMPILED, 2))
    expect(some).toHaveLength(2)
  })

  it('an id written another way is the same id, and what the database does not read as one is not', async () => {
    const plain = one.replaceAll('-', '')
    const same = [plain, `{${one}}`, `{${plain}}`, one.toUpperCase()].map((owner) =>
      record('job', { data: { owner } }),
    )
    await db.add(world, same)
    await write(...same)
    for (const job of same) expect(await columns(job)).toMatchObject({ party_id: one })
    expect(await mismatches()).toEqual([])
    const wrong = ['', ` ${one}`, `{${one}`, { id: one }, [one], 7, true, `{${two}}`].map((owner) =>
      record('job', { data: { owner }, party: one }),
    )
    const empty = record('job', { data: { owner: null } })
    await db.add(world, [...wrong, empty])
    expect(await mismatches()).toEqual(wrong.map(({ id }) => id).sort())
  })

  it('a definition without record types: every party column is one too many', async () => {
    const left = record('job', { party: one })
    await db.add(world, [left, record('job')])
    const nothing = compileAccess({ record_types: {}, roles: {}, modules: {} })
    const found = await db.inScope(world, (tx) => findPartyMismatches(tx, world, nothing))
    expect(found).toEqual([{ id: left.id, type: 'job' }])
    await db.inScope(world, (tx) => writePartyColumns(tx, world, nothing, [left.id]))
  })
})

describe('created_party_id', () => {
  it('is the party of the member who opens the record, as it stands then', async () => {
    expect(creatingParty({ isMember: true, partyId: one })).toBe(one)
    expect(creatingParty({ isMember: true, partyId: null })).toBeNull()
    expect(creatingParty({ isMember: false, partyId: one })).toBeNull()
    const job = record('job', { data: { owner: one }, created: two })
    await db.add(world, [job])
    await write(job)
    expect(await columns(job)).toMatchObject({ created_party_id: two })
    // and the application cannot change it
    const update = db.inScope(world, (tx) =>
      rowsOf(tx, sql`update record set created_party_id = ${one}::uuid where id = ${job.id}::uuid`),
    )
    await expect(update).rejects.toMatchObject({ code: '42501' })
  })
})
