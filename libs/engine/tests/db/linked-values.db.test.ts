// Filtering and sorting by a value read through links (decision 0014 §8 rule 6, §9), on the made-up definition: what is
// not seen counts as empty on every step, and the place asked in a list of links keeps counting it.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import { rowFilter, valueQuery } from '../../src/index.ts'
import type { Access, QueryStep } from '../../src/index.ts'
import { access } from './definition.ts'
import { access as readAccess } from './read-world.ts'
import { askList, STORE } from './reader.ts'
import { link, openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
let world: World
let near: Access
let owner: Access

beforeAll(async () => {
  db = await openTestDatabase()
  const [us, them] = [randomUUID(), randomUUID()]
  world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  near = access(['near'], { partyId: us })
  owner = access([], { accountOwner: true, isMember: false, partyId: null })
  const doc = (key: string, party: string, title: string | null): TestRecord =>
    record('doc', { key, party, data: { title } })
  const [hidden, first, second, untitled] = [
    doc('D1', them, 'aa'),
    doc('D2', us, 'bb'),
    doc('D3', us, 'cc'),
    doc('D4', us, null),
  ]
  const person = (key: string, party: string): TestRecord => record('person', { key, party })
  const [ours, theirs, gone] = [person('P1', us), person('P0', them), person('P9', us)]
  const job = (key: string, party = us, data = {}): TestRecord =>
    record('job', { key, party, data })
  const jobs = {
    hidden: job('J1', us, { note: 'z' }),
    first: job('J2', us, { note: 'y' }),
    second: job('J3', us, { note: 'x' }),
    untitled: job('J4'),
    none: job('J5'),
    theirs: job('J6', them),
    // origin: a job of somebody else whose doc is ours, and one of ours
    throughTheirs: job('J7'),
    throughOurs: job('J8'),
  }
  await db.add(
    world,
    [hidden, first, second, untitled, ours, theirs, gone, ...Object.values(jobs)],
    [
      link(jobs.hidden, 'doc', hidden),
      link(jobs.first, 'doc', first),
      link(jobs.second, 'doc', second),
      link(jobs.untitled, 'doc', untitled),
      link(jobs.none, 'doc', first, { deleted: true }),
      link(jobs.theirs, 'doc', second),
      link(jobs.throughTheirs, 'origin', jobs.theirs),
      link(jobs.throughOurs, 'origin', jobs.second),
      // crew of J2: P0 (hidden), P1; of J3: P1 alone, after one that was removed
      // written in the other order: the place is that of the list, not of the writing
      link(jobs.first, 'crew', ours, { position: 1 }),
      link(jobs.first, 'crew', theirs, { position: 0 }),
      link(jobs.second, 'crew', gone, { position: 0, deleted: true }),
      link(jobs.second, 'crew', ours, { position: 1 }),
    ],
  )
})
afterAll(() => db.close())

const ask = (
  who: Access,
  path: string,
  how: Parameters<typeof askList>[4],
): Promise<readonly string[] | null> =>
  db.inScope(world, (tx) => askList(tx, world, who, ['job', path], how))

describe('a field of the row itself', () => {
  it('is filtered, sorted and found empty without a set', async () => {
    expect(await ask(near, 'note', { is: 'y' })).toEqual(['J2'])
    expect((await ask(near, 'note', { sorted: true }))?.slice(0, 3)).toEqual(['J3', 'J2', 'J1'])
    expect(await ask(near, 'note', { empty: true })).toEqual(['J4', 'J5', 'J7', 'J8'])
  })
})

describe('a field one link away', () => {
  it('of a record that is not seen is empty; so is none, a removed link and an empty field', async () => {
    expect(await ask(near, 'doc.title', { is: 'aa' })).toEqual([])
    expect(await ask(near, 'doc.title', { startsWith: '' })).toEqual(['J2', 'J3'])
    expect(await ask(near, 'doc.title', { empty: true })).toEqual(['J1', 'J4', 'J5', 'J7', 'J8'])
    const sorted = await ask(near, 'doc.title', { sorted: true })
    expect(sorted).toEqual(['J2', 'J3', 'J1', 'J4', 'J5', 'J7', 'J8'])
    // whoever sees all of them: the same question answers with the record
    expect(await ask(owner, 'doc.title', { is: 'aa' })).toEqual(['J1'])
    expect((await ask(owner, 'doc.title', { sorted: true }))?.slice(0, 2)).toEqual(['J1', 'J2'])
  })

  it('a path that ends on the link asks the key', async () => {
    expect(await ask(near, 'doc', { is: 'D1' })).toEqual([])
    expect(await ask(near, 'doc', { is: 'D2' })).toEqual(['J2'])
    expect(await ask(near, 'doc', { is: 'D4' })).toEqual(['J4'])
  })
})

describe('two links away', () => {
  it('the record between is asked as well: through one that is not seen nothing is read', async () => {
    expect(await ask(near, 'origin.doc.title', { is: 'cc' })).toEqual(['J8'])
    expect(await ask(near, 'origin.doc.title', { empty: true })).toContain('J7')
    expect(await ask(owner, 'origin.doc.title', { is: 'cc' })).toEqual(['J7', 'J8'])
  })
})

describe('a link to many', () => {
  it('without a place any of the records counts, and the lowest one is sorted by', async () => {
    expect(await ask(near, 'crew', { is: 'P1' })).toEqual(['J2', 'J3'])
    expect(await ask(near, 'crew', { is: 'P0' })).toEqual([])
    expect(await ask(owner, 'crew', { is: 'P0' })).toEqual(['J2'])
    expect((await ask(owner, 'crew', { sorted: true }))?.slice(0, 2)).toEqual(['J2', 'J3'])
  })

  it('with a place only that one: a hidden record keeps its place, a removed link has none', async () => {
    expect(await ask(near, 'crew[0]', { is: 'P1' })).toEqual(['J3'])
    expect(await ask(near, 'crew[1]', { is: 'P1' })).toEqual(['J2'])
    expect(await ask(near, 'crew[0]', { empty: true })).toContain('J2')
    expect(await ask(owner, 'crew[0]', { is: 'P0' })).toEqual(['J2'])
    expect(await ask(owner, 'crew[2]', { startsWith: '' })).toEqual([])
    expect((await ask(near, 'crew[1]', { sorted: true }))?.[0]).toBe('J2')
  })
})

describe('a link with places', () => {
  it('is asked by the number of the place: an empty one is empty and nobody moves up', async () => {
    const [us, them] = [randomUUID(), randomUUID()]
    const at = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
    const [ours, theirs] = [
      record('person', { key: 'P1', party: us }),
      record('person', { key: 'P0', party: them }),
    ]
    const jobs = ['S1', 'S2', 'S3'].map((key) => record('job', { key, party: us }))
    const [first, second, third] = jobs as [TestRecord, TestRecord, TestRecord]
    await db.add(
      at,
      [ours, theirs, ...jobs],
      [
        // S1: the first place was emptied, the second is ours; S2: theirs, then ours in the last; S3: ours twice
        link(first, 'places', ours, { position: 0, deleted: true }),
        link(first, 'places', ours, { position: 1 }),
        link(second, 'places', theirs, { position: 0 }),
        link(second, 'places', ours, { position: 3 }),
        link(third, 'places', ours, { position: 0 }),
        link(third, 'places', ours, { position: 2 }),
      ],
    )
    const who = readAccess(['near'], { partyId: us })
    const list = (path: string, how: Parameters<typeof askList>[4]): Promise<unknown> =>
      db.inScope(at, (tx) => askList(tx, at, who, ['job', path], how))
    const found = async (path: string): Promise<unknown> => list(path, { is: 'P1' })
    expect(await found('places[0]')).toEqual(['S3'])
    expect(await found('places[1]')).toEqual(['S1'])
    expect(await found('places[2]')).toEqual(['S3'])
    expect(await found('places[3]')).toEqual(['S2'])
    expect(await found('places')).toEqual(['S1', 'S2', 'S3'])
    expect(await list('places[0]', { empty: true })).toEqual(['S1', 'S2'])
    expect(await list('places[1]', { sorted: true })).toEqual(['S1', 'S2', 'S3'])
    expect(await list('places[0]', { is: 'P0' })).toEqual([])
  })
})

describe('steps that end where nobody may look', () => {
  it('no grant for the target: every value is empty', async () => {
    const grant = near.record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const at = { item: null, index: null, slots: false }
    const steps: QueryStep[] = [
      { type: 'job', path: 'doc', ...at, grant },
      { type: 'doc', path: null, ...at, grant: null },
    ]
    const value = valueQuery(steps, world, STORE)
    const rows = rowFilter(grant, world)
    const count = async (condition: ReturnType<typeof value.empty>): Promise<number> => {
      const query = sql`select r.id from record r where ${rows.covers('r')} and ${condition}`
      return (await db.inScope(world, (tx) => rowsOf(tx, query))).length
    }
    expect(await count(value.some('r', () => sql<boolean>`true`))).toBe(0)
    expect(await count(value.empty('r'))).toBe(7)
    expect(await count(sql<boolean>`${value.value('r')} is null`)).toBe(7)
    expect(() => valueQuery([], world, STORE)).toThrow('no steps')
  })
})
