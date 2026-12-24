// What the time of a list depends on (decision 0019 §8), in the statements it sends and in the plan of the database: no
// answer changes when one of these goes, so no other test would notice. The times are measured by bench/records/run.ts.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { readGrants, searchRecords } from '../../src/index.ts'
import { list, LIST_MODELS, listAccess } from './list-world.ts'
import type { Asked, Lister } from './list-world.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, World } from './world.ts'

const RECORDS = 3_000

let db: TestDatabase
let world: World
let wide: Lister
let near: Lister

beforeAll(async () => {
  db = await openTestDatabase()
  const us = randomUUID()
  world = await db.project([{ id: us, kind: 'subcontractor' }])
  const userId = randomUUID()
  wide = { userId, access: listAccess(['every'], { partyId: us }) }
  near = { userId, access: listAccess(['near_things'], { partyId: us }) }
  await db.add(
    world,
    Array.from({ length: RECORDS }, (_v, n) =>
      record('thing', {
        key: `T-${String(n).padStart(5, '0')}`,
        party: n % 2 === 0 ? us : null,
        data: { mark: `T-${String(n)}`, weight: n % 50, colour: 'red' },
      }),
    ),
  )
  await db.owner.query('analyze')
}, 120_000)
afterAll(() => db.close())

interface Sent {
  readonly text: string
  readonly values: readonly unknown[]
}

/** The statements that read records, as they are sent. */
async function sentBy(work: (tx: ScopedDb) => Promise<void>): Promise<readonly Sent[]> {
  const query = vi.spyOn(pg.Client.prototype, 'query')
  try {
    await db.inScope(world, work)
    return query.mock.calls
      .map(([sent, values]: readonly unknown[]) =>
        typeof sent === 'string'
          ? { text: sent, values: (values ?? []) as unknown[] }
          : (sent as Sent),
      )
      .filter(({ text }) => /from \(?.*record r/su.test(text))
  } finally {
    query.mockRestore()
  }
}
const sentFor = (who: Lister, asked: Asked): Promise<readonly Sent[]> =>
  sentBy(async (tx) => {
    const page = await list(tx, world, who, { limit: 20, ...asked })
    expect(page.ok).toBe(true)
  })
const planOf = ({ text, values }: Sent): Promise<string> =>
  db.inScope(world, async (tx) => {
    const query = { ...sql``.compile(tx), sql: `explain (costs off) ${text}`, parameters: values }
    const { rows } = await tx.executeQuery<{ 'QUERY PLAN': string }>(query)
    return rows.map((row) => row['QUERY PLAN']).join('\n')
  })
const [UNPACKED, FENCE] = [/data \|\| '\{\}'/gu, /offset 0\) r\b/gu]
const times = (text: string, what: RegExp): number => text.match(what)?.length ?? 0

describe('a page is found by the ids alone', () => {
  it('and its records are read afterwards, by them', async () => {
    const [first, second, ...more] = await sentFor(wide, { columns: ['mark', 'weight'] })
    expect(more).toEqual([])
    expect(first?.text).toMatch(/^\s*select r\.id from record r where/u)
    expect(first?.text).not.toContain('data')
    expect(second?.text).toMatch(/r\.id = any \(\$\d+::uuid\[\]\)/u)
  })

  it.each([
    ['whoever sees every record', (): Lister => wide],
    ['somebody of one company', (): Lister => near],
  ])('by the number it is read from the index and not put in order: %s', async (_name, who) => {
    const [first] = await sentFor(who(), {})
    if (first === undefined) throw new Error('no statement')
    const plan = await planOf(first)
    expect(plan).toMatch(/Index (?:Only )?Scan using record_key_order_live on record r/u)
    // only the id is still to be compared, among records of one number
    expect(plan).not.toMatch(/^\s*(?:->\s+)?Sort$/mu)
  })
})

describe('the data of a record are unpacked once', () => {
  const weights = (n: number): object[] =>
    Array.from({ length: n }, (_v, i) => ({ field: 'weight', is_not: 1000 + i }))

  it('whatever the number of conditions, and a field is read once however often it is asked for', async () => {
    const filter = { all: [...weights(30), { field: 'mark', contains: 't' }] }
    const [first] = await sentFor(near, {
      filter,
      sort: [{ field: 'weight' }, { field: 'colour' }],
    })
    const text = first?.text ?? ''
    expect(times(text, UNPACKED)).toBe(1)
    // the database does not put the expressions back into each condition
    expect(times(text, FENCE)).toBe(2)
    // to compare and to put in order are two values, though of one field
    expect(times(text, /as "value_\d+"/gu)).toBe(4)
    expect(times(text, /jsonb_path_query_first/gu)).toBe(3)
  })

  it('and a single reading is left in its place, where the workers of the database share the rows', async () => {
    for (const asked of [
      { sort: [{ field: 'weight' }] },
      { sort: [{ field: 'twin' }, { field: 'mark' }] },
      { filter: { field: 'created_by', is: randomUUID() } },
    ]) {
      const [first] = await sentFor(wide, asked)
      expect(times(first?.text ?? '', FENCE), JSON.stringify(asked)).toBe(0)
      expect(times(first?.text ?? '', UNPACKED)).toBe(0)
    }
  })
})

describe('a number looked up among all records', () => {
  const sentToFind = ({ access, userId }: Lister, text: string): Promise<readonly Sent[]> =>
    sentBy(async (tx) => {
      const reader = { access, userId, models: LIST_MODELS, at: world }
      const { rows } = await searchRecords(tx, reader, readGrants(access), { text, limit: 20 })
      expect(rows).toHaveLength(20)
    })
  const BY_NUMBER = /Index (?:Only )?Scan using record_key_order_live on record r/u
  const ALL = /Seq Scan on record r|Index Scan using record_key_match_live/u

  it.each([
    ['whoever sees every record', (): Lister => wide],
    ['somebody of one company', (): Lister => near],
  ])('that many have: the first ones are read from the index: %s', async (_name, who) => {
    const [first, second] = await sentToFind(who(), 'T-0')
    if (first === undefined || second === undefined) throw new Error('no statement')
    const plan = await planOf(first)
    expect(plan).toMatch(BY_NUMBER)
    expect(plan).not.toMatch(ALL)
    // then the numbers are only looked through for a whole one, and what is found is read by its id
    expect(await planOf(second)).toMatch(/Index Scan (?:using|on) record_pkey/u)
  })

  it('and when a page is not among them, every number is looked through', async () => {
    // of the things that are read first none has it: they end with T-00999
    const [, second] = await sentToFind(wide, 'T-02')
    expect(second?.text).not.toContain('r.id = any (array(')
    const [, short] = await sentToFind(wide, 'T-00')
    expect(short?.text).toContain('r.id = any (array(')
  })
})
