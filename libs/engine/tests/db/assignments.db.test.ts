// Giving work and seeing to whom it was given (decision 0014 §7, §9), in random worlds against the rules written out by
// hand: who may assign a record and end that, asked of the row the way a write will, and which assignments of a record a
// person is told of.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import {
  assignmentFilter,
  checkAssign,
  checkEndAssignment,
  checkRecordAction,
  checkUpdate,
  recordParties,
  rowFilter,
} from '../../src/index.ts'
import type { Access, RecordGrant } from '../../src/index.ts'
import { rulesOf } from './by-hand.ts'
import type { NarrowScope, SmallWorld } from './by-hand.ts'
import { access, ASSIGNABLE, TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { random, randomWorld } from './random-world.ts'
import { assignment, openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

const WORLDS = 15

let db: TestDatabase
let worlds: readonly (readonly [SmallWorld & { readonly us: string }, World])[]
beforeAll(async () => {
  db = await openTestDatabase()
  const made: (typeof worlds)[number][] = []
  for (let seed = 201; seed < 201 + WORLDS; seed += 1) {
    const small = randomWorld(random(seed))
    const world = await db.project(small.parties)
    await db.add(world, small.records, small.links, small.assignments)
    made.push([small, world])
  }
  worlds = made
})
afterAll(() => db.close())

interface Person {
  readonly roles: readonly string[]
  readonly reads: readonly (NarrowScope | 'all')[]
  readonly gives: readonly (NarrowScope | 'all')[]
  readonly accountOwner?: true
}
const PEOPLE: Readonly<Record<string, Person>> = {
  'gives in the own scope': { roles: ['near_gives'], reads: ['own'], gives: ['own'] },
  'gives in the assigned scope': { roles: ['far_gives'], reads: ['assigned'], gives: ['assigned'] },
  'gives in the assigned scope, reads in both': {
    ...{ roles: ['near', 'far_gives'], reads: ['own', 'assigned'], gives: ['assigned'] },
  },
  'gives in the own scope, reads everything': {
    ...{ roles: ['all', 'near_gives'], reads: ['all'], gives: ['own'] },
  },
  'gives everything': { roles: ['all_gives'], reads: ['all'], gives: ['all'] },
  'only reads, in the assigned scope': { roles: ['far'], reads: ['assigned'], gives: [] },
  'only reads, in the own scope': { roles: ['near'], reads: ['own'], gives: [] },
  'owns the account': { roles: [], reads: ['all'], gives: [], accountOwner: true },
}

/** Whether the record is the party's by a column. Of all types only a call has a second party. */
function isTheirs(r: TestRecord, me: string, scope: NarrowScope): boolean {
  if (r.party === me && hasOwner(r)) return true
  return scope === 'own' ? r.type === 'call' && r.second === me : r.created === me
}
const hasOwner = ({ type }: TestRecord): boolean => type !== 'card' && type !== 'proof'

interface ByHand {
  readonly sees: (r: TestRecord) => boolean
  readonly gives: (r: TestRecord) => boolean
}

function byHand(world: SmallWorld, me: string, { reads, gives }: Person): ByHand {
  const rules = rulesOf(world, me)
  const sees = (r: TestRecord): boolean =>
    !r.deleted &&
    reads.some(
      (scope) =>
        scope === 'all' || rules[r.type as TypeName][scope](r).some((way) => way !== false),
    )
  const canBeGiven = (r: TestRecord): boolean => ASSIGNABLE.some((type) => type === r.type)
  return {
    sees,
    gives: (r) =>
      sees(r) && canBeGiven(r) && gives.some((scope) => scope === 'all' || isTheirs(r, me, scope)),
  }
}

interface Row {
  readonly id: string
  readonly marks: unknown
  readonly parties: unknown
}

/** The records of the type that may be assigned, by the checks of a write. */
async function givable(tx: ScopedDb, who: Access, world: World, type: TypeName): Promise<string[]> {
  const [read, grant] = [who.record(type, 'read'), who.record(type, 'assign')]
  if (read === null || grant === null) return []
  const rows = rowFilter(read, world)
  const parties = recordParties(grant, world)
  const query = sql`select r.id, ${rows.marks('r')} as marks, ${parties.parties('r')} as parties from record r
                     where r.type = ${type} order by r.id`
  const found = await rowsOf<Row>(tx, query)
  return found.flatMap(({ id, marks, parties: ofRow }) => {
    const target = { marks: rows.marksOf(marks, id), parties: parties.partiesOf(ofRow, id) }
    const ends = checkEndAssignment(who, grant, target)
    expect(checkAssign(who, grant, target, 'third_party')).toEqual(ends)
    return ends.ok ? [id] : []
  })
}

/** The records of the type that may be changed, and as well deleted. */
async function writable(
  tx: ScopedDb,
  who: Access,
  world: World,
  type: TypeName,
): Promise<string[]> {
  const [read, update, remove] = [
    who.record(type, 'read'),
    who.record(type, 'update'),
    who.record(type, 'delete'),
  ]
  // a type with ways of the other kind only has no grant to write
  if (read === null || update === null || remove === null) return []
  const rows = rowFilter(read, world)
  const [changed, deleted] = [recordParties(update, world), recordParties(remove, world)]
  const query = sql`select r.id, ${rows.marks('r')} as marks, ${changed.parties('r')} as parties,
                           ${deleted.parties('r')} as deleted
                      from record r where r.type = ${type} order by r.id`
  const found = await rowsOf<Row & { readonly deleted: unknown }>(tx, query)
  return found.flatMap((row) => {
    const { id } = row
    const marks = rows.marksOf(row.marks, id)
    const may = checkUpdate(who, type, { marks, parties: changed.partiesOf(row.parties, id) }, {})
    const mayDelete = { marks, parties: deleted.partiesOf(row.deleted, id) }
    expect(checkRecordAction(who, type, 'delete', mayDelete)).toEqual(may)
    return may.ok ? [id] : []
  })
}

/** 'record party' of every live assignment the person is told of. */
async function told(tx: ScopedDb, who: Access, world: World, type: TypeName): Promise<string[]> {
  const read = who.record(type, 'read') as RecordGrant<'read'>
  const shows = assignmentFilter(who, read, world)
  const query = sql`select a.record_id, a.party_id from record_assignment a join record r on r.id = a.record_id
                     where a.deleted_at is null and ${shows('r', sql`a.party_id`)}`
  const found = await rowsOf<{ record_id: string; party_id: string }>(tx, query)
  return found.map(({ record_id, party_id }) => `${record_id} ${party_id}`).sort()
}

describe('who gives work, and who is told of it, as worked out by hand', () => {
  it.each(Object.entries(PEOPLE))('%s', async (_name, one) => {
    const totals = { given: 0, seenNotGiven: 0, told: 0, own: 0, kept: 0 }
    for (const [n, [small, world]] of worlds.entries()) {
      const accountOwner = one.accountOwner === true
      const who = access(one.roles, { partyId: small.us, accountOwner, isMember: !accountOwner })
      const { sees, gives } = byHand(small, small.us, one)
      const answers = await db.inScope(world, async (tx) => {
        const all = new Map<TypeName, readonly [given: string[], told: string[]]>()
        for (const type of TYPES)
          all.set(type, [await givable(tx, who, world, type), await told(tx, who, world, type)])
        return all
      })
      for (const [type, [given, toldOf]] of answers) {
        const label = `world ${String(n)}, ${type}`
        const ofType = small.records.filter((r) => r.type === type)
        const mayGive = ofType.filter(gives).map(({ id }) => id)
        expect(given, label).toEqual(mayGive.sort())

        const live = small.assignments.flatMap(({ record: id, party, deleted }) => {
          const r = ofType.find((other) => other.id === id)
          return r === undefined || deleted ? [] : [{ r, party }]
        })
        const shown = live.filter(
          ({ r, party }) =>
            sees(r) && (one.reads.includes('all') || gives(r) || party === small.us),
        )
        expect(toldOf, label).toEqual(shown.map(({ r, party }) => `${r.id} ${party}`).sort())
        totals.given += mayGive.length
        totals.seenNotGiven += ofType.filter((r) => sees(r) && !gives(r)).length
        totals.told += shown.length
        totals.own += shown.filter(({ party }) => party === small.us).length
        totals.kept += live.filter(({ r }) => sees(r)).length - shown.length
      }
    }
    if (one.gives.length > 0) expect(totals.given).toBeGreaterThan(50)
    expect(totals.seenNotGiven).toBeGreaterThan(50)
    expect(totals.own).toBeGreaterThan(20)
    // those of other parties are kept from who neither gives the work nor sees everything
    if (one.reads.includes('all')) expect(totals.kept).toBe(0)
    else expect(totals.kept).toBeGreaterThan(20)
  })
})

describe('work given to a party is written by it like its own, as worked out by hand', () => {
  const WRITERS: readonly (readonly [string, NarrowScope])[] = [
    ['near_writes', 'own'],
    ['far_writes', 'assigned'],
  ]
  it.each(WRITERS)('%s', async (role, scope) => {
    const totals = { written: 0, onlyGiven: 0, onlySeen: 0 }
    for (const [n, [small, world]] of worlds.entries()) {
      const who = access([role], { partyId: small.us })
      const rules = rulesOf(small, small.us)
      for (const type of TYPES) {
        const written = await db.inScope(world, (tx) => writable(tx, who, world, type))
        const given = (r: TestRecord): boolean =>
          scope === 'assigned' &&
          ASSIGNABLE.some((t) => t === type) &&
          small.assignments.some((a) => a.record === r.id && a.party === small.us && !a.deleted)
        const theirs = (r: TestRecord): boolean => isTheirs(r, small.us, scope)
        const live = small.records.filter((r) => r.type === type && !r.deleted)
        const expected = live.filter((r) => theirs(r) || given(r))
        expect(written, `world ${String(n)}, ${type}`).toEqual(expected.map(({ id }) => id).sort())
        totals.written += expected.length
        totals.onlyGiven += expected.filter((r) => !theirs(r)).length
        totals.onlySeen += live.filter(
          (r) => !expected.includes(r) && rules[type][scope](r).some((way) => way !== false),
        ).length
      }
    }
    expect(Math.min(totals.written, totals.onlySeen)).toBeGreaterThan(40)
    if (scope === 'assigned') expect(totals.onlyGiven).toBeGreaterThan(20)
    else expect(totals.onlyGiven).toBe(0)
  })
})

it('two companies are given one record: neither is told of the other, who gives it is told of both', async () => {
  const [main, one, other] = [randomUUID(), randomUUID(), randomUUID()]
  const world = await db.project([
    { id: main, kind: 'main_contractor' },
    { id: one, kind: 'third_party' },
    { id: other, kind: 'third_party' },
  ])
  const job = record('job', { party: main, created: main })
  await db.add(world, [job], [], [assignment(job, one), assignment(job, other)])
  const toldTo = (who: Access): Promise<string[]> =>
    db.inScope(world, (tx) => told(tx, who, world, 'job'))
  const inspector = (partyId: string): Access => access(['far'], { partyId })
  expect(await toldTo(inspector(one))).toEqual([`${job.id} ${one}`])
  expect(await toldTo(inspector(other))).toEqual([`${job.id} ${other}`])
  const both = [`${job.id} ${one}`, `${job.id} ${other}`].sort()
  expect(await toldTo(access(['near_gives'], { partyId: main }))).toEqual(both)
  expect(await toldTo(access(['all'], { partyId: null }))).toEqual(both)
  // the owner of the record that gives no work is not told to whom it went
  expect(await toldTo(access(['near'], { partyId: main }))).toEqual([])
})

describe('what belongs to another row or another person is an error, not an answer', () => {
  const [us, them] = [randomUUID(), randomUUID()]
  const [given, ours] = [record('job', { party: them }), record('job', { party: us })] as const
  const [auditor, other] = [us, them].map((partyId) => access(['far_gives'], { partyId })) as [
    Access,
    Access,
  ]
  const grantOf = <A extends 'read' | 'assign'>(who: Access, action: A): RecordGrant<A> => {
    const grant = who.record('job', action)
    if (grant === null) throw new Error('no grant')
    return grant
  }
  let world: World
  beforeAll(async () => {
    world = await db.project([us, them].map((id) => ({ id, kind: 'third_party' })))
    await db.add(world, [given, ours], [], [assignment(given, us), assignment(given, them)])
  })

  it('the parties of a record', async () => {
    const [assign, again] = [1, 2].map(() => recordParties(grantOf(auditor, 'assign'), world)) as [
      ReturnType<typeof recordParties<'assign'>>,
      ReturnType<typeof recordParties<'assign'>>,
    ]
    const query = sql`select r.id, ${assign.parties('r')} as parties from record r where r.type = 'job'`
    const found = await db.inScope(world, (tx) => rowsOf<Row>(tx, query))
    const of = ({ id }: TestRecord): unknown => found.find((row) => row.id === id)?.parties
    expect(() => assign.partiesOf(of(given), given.id)).not.toThrow()
    expect(() => assign.partiesOf(of(ours), given.id)).toThrow('of this row')
    expect(() => again.partiesOf(of(given), given.id)).toThrow('of this filter')
    for (const value of [null, {}, [], 'x', [1, given.id, null]])
      expect(() => assign.partiesOf(value, given.id), JSON.stringify(value)).toThrow('row filter')
  })

  it('the grant for the list of assignments', () => {
    const [read, foreign] = [grantOf(auditor, 'read'), grantOf(other, 'read')]
    const byHand: unknown = { type: read.type, action: read.action, permits: read.permits }
    const forged = Object.create(read) as RecordGrant<'read'>
    for (const grant of [foreign, forged, byHand as RecordGrant<'read'>])
      expect(() => assignmentFilter(auditor, grant, world)).toThrow(/grant/u)
    expect(() => assignmentFilter(auditor, read, world)).not.toThrow()
  })
})
