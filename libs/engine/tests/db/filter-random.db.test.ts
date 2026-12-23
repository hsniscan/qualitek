// The row filter against a second account of the same rules (decision 0014 §8): in small random worlds with deleted
// records, removed links, records without a party and links to a wrong type, the rows and the marks are those worked out
// by hand in memory.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import { rowFilter } from '../../src/index.ts'
import type { Access, PermitMark, RecordGrant, Way } from '../../src/index.ts'
import { coveredSets } from '../../src/access/row-filter.ts'
import { rulesOf } from './by-hand.ts'
import type { Opened, SmallWorld } from './by-hand.ts'
import { access, TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { random, randomWorld } from './random-world.ts'
import { link, openTestDatabase, record, rowsOf, textOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

const WORLDS = 25
/** Roles, and whether they are those of the owner of the account. */
const PEOPLE: readonly (readonly [string, readonly string[], boolean])[] = [
  ['own scope', ['near'], false],
  ['assigned scope', ['far'], false],
  ['two roles of one scope', ['near', 'nearer'], false],
  ['two scopes', ['near', 'far'], false],
  ['a narrow role beside one that sees all', ['all', 'near'], false],
  ['the owner of the account with a narrow role', ['far'], true],
]

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const hasWhole = (way: Way): boolean => way.kind === 'via' && way.whole !== undefined

/** The marks a row must carry: per permit, all of it, none of it, or by which ways it is open. */
function marksByHand(
  grant: RecordGrant,
  r: TestRecord,
  world: SmallWorld,
  me: string,
): PermitMark[] {
  const rules = rulesOf(world, me)[grant.type as TypeName]
  return grant.permits.map(({ reach, role }) => {
    if (r.type !== grant.type || r.deleted) return false
    if (reach === 'all') return true
    const scope = role === 'far' ? 'assigned' : 'own'
    const opened = rules[scope](r).filter((way): way is Opened => way !== false)
    if (opened.length === 0) return false
    return reach.some(hasWhole) ? opened : true
  })
}

const seen = (r: TestRecord, grant: RecordGrant, marks: readonly PermitMark[]): boolean =>
  r.type === grant.type && !r.deleted && marks.some((mark) => mark !== false)

const grantOf = (who: Access, type: string): RecordGrant<'read'> => {
  const grant = who.record(type, 'read')
  if (grant === null) throw new Error(`no grant for ${type}`)
  return grant
}

interface Row {
  readonly id: string
  readonly marks: unknown
  readonly many?: unknown
}

/** As the superuser that owns the tables, whom no row level security stops. */
async function asOwner(query: ReturnType<typeof sql>): Promise<string[]> {
  const { text, values } = textOf(query)
  return (await db.owner.query<Row>(text, values)).rows.map(({ id }) => id)
}

describe('rows and marks are those worked out by hand', () => {
  it.each(PEOPLE)('%s', async (_name, roles, accountOwner) => {
    const totals = { seen: 0, unseen: 0, closed: 0, whole: 0, given: 0 }
    for (let seed = 1; seed <= WORLDS; seed += 1) {
      const small = randomWorld(random(seed))
      const world: World = await db.project(small.parties)
      await db.add(world, small.records, small.links, small.assignments)
      const who = access(roles, { partyId: small.us, accountOwner })
      const everySeen: string[] = []
      for (const type of TYPES) {
        const grant = grantOf(who, type)
        const rows = rowFilter(grant, world)
        const listed = sql`select r.id from record r where ${rows.covers('r')} order by r.id`
        const marked = sql`select r.id, ${rows.marks('r')} as marks, ${rows.marks('r', 'many')} as many from record r where r.project_id = ${world.projectId}`
        const [ids, all] = await db.inScope(world, async (tx) => [
          (await rowsOf<Row>(tx, listed)).map(({ id }) => id),
          await rowsOf<Row>(tx, marked),
        ])
        const label = `world ${String(seed)}, ${type}`
        const byHand = new Map(
          small.records.map((r) => [r.id, marksByHand(grant, r, small, small.us)]),
        )
        const expected = small.records.filter((r) => seen(r, grant, byHand.get(r.id) ?? []))
        expect(ids, label).toEqual(expected.map(({ id }) => id).sort())
        everySeen.push(...ids)
        // the statement itself stays in the project, not only the policy of the tables
        expect(await asOwner(listed), label).toEqual(ids)
        expect(all).toHaveLength(small.records.length)
        for (const { id, marks } of all)
          expect(rows.marksOf(marks, id).of(grant), `${label}, ${id}`).toEqual(byHand.get(id))
        // asked for many rows some of them are looked up in a set: the same answers
        for (const { id, many } of all)
          expect(rows.marksOf(many, id).of(grant), `${label}, ${id}`).toEqual(byHand.get(id))

        totals.seen += ids.length
        totals.unseen += small.records.filter((r) => r.type === type).length - ids.length
        const opened = [...byHand.values()]
          .flat()
          .flatMap((mark) => (typeof mark === 'object' ? mark : []))
        totals.closed += opened.filter(({ whole }) => !whole).length
        totals.whole += opened.filter(({ whole }) => whole).length
        // rows nothing but an assignment opens
        const without = { ...small, assignments: [] }
        totals.given += expected.filter(
          (r) => !seen(r, grant, marksByHand(grant, r, without, small.us)),
        ).length
      }
      // asked for every type at once, as the list of operations does
      // each record looked up, every record read, and by turns
      for (const lookedUp of [1_000, -1, 3]) {
        const grants = TYPES.map((type) => grantOf(who, type))
        const { queries, sets } = coveredSets([grants], lookedUp, world)
        const [ids = sql``] = sets
        const asked = queries.length === 0 ? ids : sql`with ${sql.join([...queries])} ${ids}`
        const all = await db.inScope(world, (tx) => rowsOf<Row>(tx, asked))
        const label = `world ${String(seed)}, up to ${String(lookedUp)}`
        expect(all.map(({ id }) => id).sort(), label).toEqual(everySeen.sort())
      }
    }
    // the worlds hold enough of each kind to mean something
    expect(totals.seen).toBeGreaterThan(100)
    expect(totals.unseen).toBeGreaterThan(100)
    const [near, far] = [roles.includes('near'), roles.includes('far')]
    if (near || !accountOwner) {
      expect(totals.closed).toBeGreaterThan(near ? 50 : 40)
      expect(totals.whole).toBeGreaterThan(near ? 50 : 40)
    }
    if (far && !accountOwner) expect(totals.given).toBeGreaterThan(70)
    else expect(totals.given).toBe(0)
  })
})

it('a file whose list leads to a record of another type stays closed, even to our own', async () => {
  const us = randomUUID()
  const world = await db.project([{ id: us, kind: 'subcontractor' }])
  const [right, wrong] = [record('sheet'), record('sheet')] as const
  const [job, doc] = [record('job', { party: us }), record('doc', { party: us })] as const
  await db.add(
    world,
    [right, wrong, job, doc],
    [link(right, 'jobs', job), link(wrong, 'jobs', job), link(wrong, 'jobs', doc, { position: 1 })],
  )
  const grant = grantOf(access(['near'], { partyId: us }), 'sheet')
  const rows = rowFilter(grant, world)
  const query = sql`select r.id, ${rows.marks('r')} as marks from record r where ${rows.covers('r')}`
  const found = await db.inScope(world, (tx) => rowsOf<Row>(tx, query))
  const marks = new Map(
    found.map(({ id, marks: value }) => [id, rows.marksOf(value, id).of(grant)]),
  )
  expect(marks.get(right.id)).toEqual([[{ way: 1, whole: true }]])
  expect(marks.get(wrong.id)).toEqual([[{ way: 1, whole: false }]])
})
