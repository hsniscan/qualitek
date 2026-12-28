// What points to a record, for whoever sees it (decision 0032, K2): in small random worlds the groups, their numbers
// and their records are those worked out by hand. Two links are closed on the records that others share (`whole`), and
// one role opens records whose link only another role shows: neither may be counted.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { arr, get } from '@qualitek/definition/json'
import type { FixtureOp } from '@qualitek/definition/testing'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  LINKED,
  readLinked,
} from '../../src/index.ts'
import type { Access } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { rulesOf } from './by-hand.ts'
import type { Opened, SmallWorld } from './by-hand.ts'
import { FILTER_DEFINITION, TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { random, randomWorld } from './random-world.ts'
import { openTestDatabase } from './world.ts'
import type { TestDatabase, TestRecord } from './world.ts'

const WORLDS = Number(process.env['LINKED_WORLDS'] ?? 8)

/** The fields a way with a `whole` closes; `jobs` and `person` are links others are found by. */
const CLOSED: Readonly<Partial<Record<TypeName, readonly string[]>>> = {
  sheet: ['scan', 'jobs'],
  card: ['scan', 'person'],
}
/** Of every way of these types that has a `whole`. */
const closing: readonly FixtureOp[] = Object.entries(CLOSED).flatMap(([type, fields]) => {
  const ways = ['record_types', type, 'party_access', 'via']
  const all = ways.reduce<JsonValue | undefined>((node, key) => get(node, key), FILTER_DEFINITION)
  return arr(all).flatMap((way, n) =>
    get(way, 'whole') === undefined ? [] : [{ at: [...ways, n, 'whole', 'fields'], set: fields }],
  )
})
const reads = Object.fromEntries(TYPES.map((type) => [type, ['read']]))
/** What the role that opens a record does not show of it. */
const HIDDEN: Readonly<Record<string, readonly string[]>> = {
  ...{ call: ['jobs'], job: ['doc', 'origin'], doc: ['proofs'], spot: ['person'] },
}
const DEFINITION = change(FILTER_DEFINITION, ...closing, {
  at: ['roles', 'opens'],
  set: role({ party_scope: 'own', records: reads, hidden_fields: HIDDEN }),
})
const COMPILED = compileAccess(DEFINITION)
const MODELS = compileRecords(DEFINITION)

const PEOPLE: readonly (readonly string[])[] = [
  ...[['near'], ['far'], ['opens'], ['opens', 'far'], ['near', 'far'], ['all', 'opens']],
]
const SCOPES: Readonly<Record<string, 'own' | 'assigned' | 'all'>> = {
  ...{ near: 'own', opens: 'own', far: 'assigned', all: 'all' },
}
/** Every link there is. */
const LINKS: readonly (readonly [TypeName, string, TypeName])[] = [
  ['call', 'jobs', 'job'],
  ['sheet', 'jobs', 'job'],
  ['job', 'crew', 'person'],
  ['job', 'doc', 'doc'],
  ['job', 'draft', 'doc'],
  ['job', 'origin', 'job'],
  ['card', 'person', 'person'],
  ['spot', 'person', 'person'],
  ['doc', 'proofs', 'proof'],
]

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

/** What one role shows by hand: null: not the record; otherwise whether the field stands on it. */
function shownBy(
  key: string,
  r: TestRecord,
  field: string | null,
  { world, me, who }: { readonly world: SmallWorld; readonly me: string; readonly who: Access },
): boolean {
  if (r.deleted) return false
  if (field !== null && key === 'opens' && HIDDEN[r.type]?.includes(field) === true) return false
  const scope = SCOPES[key] ?? 'own'
  if (scope === 'all') return true
  const type = r.type as TypeName
  const rules = rulesOf(world, me)[type]
  const opened = rules[scope](r).filter((way): way is Opened => way !== false)
  if (field === null || CLOSED[type]?.includes(field) !== true) return opened.length > 0
  const permit = who.record(type, 'read')?.permits.find((one) => one.role === key)
  return opened.some(({ way, whole: holds }) => {
    const reached = permit === undefined || permit.reach === 'all' ? undefined : permit.reach[way]
    return holds || reached?.kind !== 'via' || reached.whole === undefined
  })
}

it('counts and tells the records the person sees, by a link they see, and no other', async () => {
  const next = random(3217)
  const count = { targets: 0, unseen: 0, linked: 0, kept: 0 }
  for (let n = 0; n < WORLDS; n += 1) {
    const small = randomWorld(next)
    const world = await db.project(small.parties)
    await db.add(world, small.records, small.links, small.assignments)
    for (const roles of PEOPLE) {
      const who = effectiveAccess(COMPILED, person(roles, { partyId: small.us }))
      const by = { world: small, me: small.us, who }
      const reader = { access: who, models: MODELS, userId: world.userId, at: world }
      const sees = (r: TestRecord, field: string | null): boolean =>
        roles.some((key) => shownBy(key, r, field, by))
      await db.inScope(world, async (tx) => {
        for (const target of small.records) {
          const grant = who.record(target.type, 'read')
          if (grant === null) throw new Error(`nobody reads ${target.type}`)
          const found = await readLinked(tx, reader, grant, target.id)
          const isSeen = sees(target, null)
          expect(found === null, `${target.type} ${roles.join(' ')}`).toBe(!isSeen)
          if (found === null || found === 'unknown_page') {
            count.unseen += 1
            continue
          }
          count.targets += 1
          const expected = LINKS.filter(([, , to]) => to === target.type).flatMap(
            ([type, field]) => {
              const from = small.links
                .filter((l) => !l.deleted && l.field === field && l.to === target.id)
                .map((l) => small.records.find(({ id }) => id === l.from))
                .filter((r): r is TestRecord => r?.type === type && !r.deleted)
              const all = [...new Set(from)]
              const own = all.filter((r) => sees(r, field)).map(({ id }) => id)
              count.kept += all.length - own.length
              count.linked += own.length
              return own.length === 0 ? [] : [[`${type}.${field}`, own.length, own.toSorted()]]
            },
          )
          const given = found.map(({ type, field, count: many, records }) => [
            ...[`${type}.${field}`, many, records.map(({ id }) => id).toSorted()],
          ])
          const byName = (a: readonly unknown[], b: readonly unknown[]): number =>
            String(a[0]) < String(b[0]) ? -1 : 1
          // more than are given at once: then those given are some of them
          for (const [i, [name, many, ids]] of expected.toSorted(byName).entries()) {
            const [ofName, ofMany, ofIds] = given.toSorted(byName)[i] ?? []
            expect([ofName, ofMany]).toEqual([name, many])
            if ((many as number) <= LINKED.first) expect(ofIds).toEqual(ids)
            else expect(ids).toEqual(expect.arrayContaining(ofIds as string[]))
          }
          expect(given.length).toBe(expected.length)
        }
      })
    }
  }
  expect(closing).toHaveLength(3)
  expect(count.targets).toBeGreaterThan(400)
  expect(count.unseen).toBeGreaterThan(400)
  expect(count.linked).toBeGreaterThan(400)
  expect(count.kept).toBeGreaterThan(200)
})
