// What the time of the row filter depends on, asked of the database itself (decision 0014 §8): that it works a set out
// once and looks the rows up in it, whatever it guesses about the filters beside it, and that the list of operations
// finds what an operation changed by an index. The times themselves are measured by bench/access/run.ts.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sql } from '@qualitek/db/query'
import { askOperations, LIMITS } from '../../src/access/operation-list.ts'
import type { Limits } from '../../src/access/operation-list.ts'
import { queryPath, rowFilter, valueQuery } from '../../src/index.ts'
import type { Access } from '../../src/index.ts'
import { access } from './definition.ts'
import { addOperations } from './operations.ts'
import { STORE } from './reader.ts'
import { assignment, link, openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'
import { NO_DOUBTS } from '../support.ts'

const RECORDS = 2_000

let db: TestDatabase
let world: World
let near: Access
let far: Access

beforeAll(async () => {
  db = await openTestDatabase()
  const us = randomUUID()
  world = await db.project([{ id: us, kind: 'subcontractor' }])
  near = access(['near'], { partyId: us })
  far = access(['far'], { partyId: us })
  const jobs = Array.from({ length: RECORDS }, (_v, i) =>
    record('job', {
      party: i % 2 === 0 ? us : null,
      data: { note: String(i % 10), fee: String(i % 7) },
    }),
  )
  const docs = Array.from({ length: 50 }, (_v, i) =>
    record('doc', { party: us, data: { title: String(i) } }),
  )
  const calls = Array.from({ length: 200 }, () => record('call', { second: us }))
  await db.add(
    world,
    [...jobs, ...docs, ...calls],
    jobs.flatMap((job, i) => [
      link(job, 'doc', docs[i % docs.length] ?? job),
      link(calls[i % calls.length] ?? job, 'jobs', job),
    ]),
    jobs.filter((_job, i) => i % 3 === 0).map((job) => assignment(job, us)),
  )
  await db.owner.query('analyze')
})
afterAll(() => db.close())

const planOf = (query: ReturnType<typeof sql>): Promise<string> =>
  db.inScope(world, async (tx) => {
    const rows = await rowsOf<{ 'QUERY PLAN': string }>(
      tx,
      sql`explain (verbose, costs off) ${query}`,
    )
    return rows.map((row) => row['QUERY PLAN']).join('\n')
  })

/** Subplans whose result is hashed, and those run again for each row. */
const subplans = (plan: string): { hashed: number; repeated: string[] } => ({
  hashed: (plan.match(/\(hashed SubPlan \d+\)/gu) ?? []).length,
  repeated: plan.match(/ANY \([^)]*= \(SubPlan \d+\)/gu) ?? [],
})

describe('the sets are worked out once', () => {
  const TWO_FILTERS = sql`r.data ->> 'note' = '3' and r.data ->> 'fee' = '4'`

  it('beside two filters on fields, about which the database knows nothing', async () => {
    const grant = near.record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const rows = rowFilter(grant, world)
    const plan = await planOf(
      sql`select r.id from record r where ${rows.covers('r')} and ${TWO_FILTERS} order by r.key limit 100`,
    )
    expect(subplans(plan), plan).toEqual({ hashed: 1, repeated: [] })
    // no join of the rows with the set either: that is what a plain "in" becomes
    expect(plan).not.toMatch(/Semi Join|Join Filter: \(?r\.id/u)
  })

  it('and the marks are asked of the rows that are given, not worked out as a set once more', async () => {
    const grant = near.record('job', 'read')
    if (grant === null) throw new Error('no grant')
    const rows = rowFilter(grant, world)
    // without a filter the database expects many rows and would hash everything the ways open for a page of them
    const plan = await planOf(
      sql`select r.id, ${rows.marks('r')} as marks from record r where ${rows.covers('r')} order by r.key limit 100`,
    )
    expect(subplans(plan), plan).toEqual({ hashed: 1, repeated: [] })
    expect(plan).toMatch(/EXISTS\(SubPlan \d+\)/u)
  })

  // the first is given itself, the others through a job: one step and two
  it.each(['job', 'doc', 'proof'])('of the assignments of a company, for a %s', async (type) => {
    const grant = far.record(type, 'read')
    if (grant === null) throw new Error('no grant')
    const rows = rowFilter(grant, world)
    const list = (filter: ReturnType<typeof sql>): Promise<string> =>
      planOf(
        sql`select r.id, ${rows.marks('r')} as marks from record r where ${rows.covers('r')} and ${filter} order by r.key limit 100`,
      )
    for (const filter of [sql`true`, TWO_FILTERS]) {
      const plan = await list(filter)
      expect(subplans(plan), plan).toEqual({ hashed: 1, repeated: [] })
      expect(plan).not.toMatch(/Semi Join|Join Filter: \(?r\.id/u)
      // the marks look the assignment of the row up
      expect(plan).toMatch(/EXISTS\(SubPlan \d+\)/u)
      expect(plan).toMatch(/record_assignment_live\b/u)
    }
  })

  it('for a value read through a link', async () => {
    const grant = near.record('job', 'read')
    const steps = grant && queryPath(near, grant, 'doc.title')
    if (grant === null || steps === null) throw new Error('unknown field')
    const rows = rowFilter(grant, world)
    const title = valueQuery(steps, world, STORE)
    const filtered = await planOf(
      sql`select r.id from record r where ${rows.covers('r')} and ${title.some('r', (v) => sql<boolean>`${v} = '3'`)}`,
    )
    expect(subplans(filtered).repeated, filtered).toEqual([])
    expect(subplans(filtered).hashed).toBeGreaterThanOrEqual(2)
    const sorted = await planOf(
      sql`select r.id from record r where ${rows.covers('r')} order by ${title.value('r')} nulls last limit 100`,
    )
    // looked up in one value that is there before the rows are read, not joined
    expect(sorted).toMatch(/Sort Key: \(\(\(InitPlan \d+\)\.col1 ->> /u)
  })
})

describe('the list of operations', () => {
  const BIG = 5_000
  let project: World
  let who: Access

  /** A long history of small operations below five of 5,000 records each. */
  beforeAll(async () => {
    const [us, them] = [randomUUID(), randomUUID()]
    project = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
    who = access(['near', 'far'], { partyId: us })
    const all = Array.from({ length: 2 * BIG }, (_v, i) =>
      record('job', { party: i % 3 === 0 ? us : them }),
    )
    await db.add(project, all)
    const some = (n: number, count: number): TestRecord[] =>
      Array.from({ length: count }, (_v, i) => all[(n * 37 + i) % all.length] as TestRecord)
    await addOperations(
      db.owner,
      project,
      Array.from({ length: 2_000 }, (_v, n) => ({
        id: `0190f000-0000-7000-8000-${String(n).padStart(12, '0')}`,
        ...{ kind: 'bulk_edit', changes: some(n, n < 1_995 ? 10 : BIG) },
      })),
    )
    await db.owner.query('analyze')
  }, 120_000)

  /** The statements that give the operations, as they are sent. */
  async function statements(
    limits: Limits,
  ): Promise<readonly { text: string; values: unknown[] }[]> {
    const query = vi.spyOn(pg.Client.prototype, 'query')
    try {
      const viewer = { access: who, people: null, models: NO_DOUBTS, userId: project.userId }
      await db.inScope(project, (tx) => askOperations(tx, viewer, { limit: 50 }, project, limits))
      return query.mock.calls
        .map(([sent, values]: readonly unknown[]) =>
          typeof sent === 'string'
            ? { text: sent, values: (values ?? []) as unknown[] }
            : (sent as { text: string; values: unknown[] }),
        )
        .filter(({ text }) => /select p\.\*/u.test(text))
    } finally {
      query.mockRestore()
    }
  }

  const explained = (text: string, values: readonly unknown[]): Promise<string> =>
    db.inScope(project, async (tx) => {
      await sql`select set_config('jit', 'off', true)`.execute(tx)
      const query = { ...sql``.compile(tx), sql: `explain (costs off) ${text}`, parameters: values }
      const { rows } = await tx.executeQuery<{ 'QUERY PLAN': string }>(query)
      return rows.map((row) => row['QUERY PLAN']).join('\n')
    })
  /** In which ways the changes are read, one for each place. */
  const reads = (plan: string): string[] =>
    [...plan.matchAll(/(\w[\w ]*?)(?: using (\w+))? on record_change\b/gu)].map(
      ([, way = '', index = way]) => index.trim(),
    )

  const NEWEST = { ...LIMITS, changes: 1_000_000 }
  it.each([
    ['the newest, asked one by one', { ...NEWEST, oneByOne: 5_000 }, 5],
    ['the older ones, asked with sets', { ...LIMITS, changes: 0 }, 6],
  ] as const)(
    'reads the changes by their indexes under large operations: %s',
    async (_name, limits, times) => {
      const [first, ...more] = await statements(limits)
      expect(more).toEqual([])
      if (first === undefined) throw new Error('no statement')
      const { text, values } = first
      const plan = await explained(text, values)
      expect(reads(plan), plan).toHaveLength(times)
      for (const way of reads(plan))
        expect(way, plan).toMatch(/^(?:record_change_(?:operation|record_seq)|Bitmap Heap Scan)$/u)
      // whether an operation opened a record is asked of that record: by the operation it was all of its changes again
      expect(plan, plan).toMatch(/record_change_record_seq on record_change m(?:_\d+)?\n/u)
    },
  )
})
