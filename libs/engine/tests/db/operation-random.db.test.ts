// The list of operations against a second account of the same rules (decision 0019 §8): in small random worlds with
// changes of every form, the operations, the number of records, who did it and what can be undone are those worked out by
// hand in memory (told-by-hand.ts). Each world is asked in every way the list has, and page by page.
// The definition has the four new ways of the ready packages (decision 0020) in the same forms: through the owner of the
// linked record without a condition (card.person: the report, the item of a package), to a second party with one
// (person: the prefabricated piece), and from given work backwards (doc: the drawing).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { nameableId } from '../../src/access/actor.ts'
import { askOperations, LIMITS } from '../../src/access/operation-list.ts'
import type { Limits, ListedOperation, OperationPage } from '../../src/access/operation-list.ts'
import { compileRecords, readHistory } from '../../src/index.ts'
import type { HistoryPage, PastOperation, RecordHistory } from '../../src/index.ts'
import { access, FILTER_DEFINITION } from './definition.ts'
import { addHistory, randomHistory } from './history.ts'
import type { HistoryOperation, TestChange } from './history.ts'
import { random, randomWorld } from './random-world.ts'
import { nameByHand, toldByHand, toldOf } from './told-by-hand.ts'
import type { HandPerson, ToldOperation } from './told-by-hand.ts'
import { openTestDatabase } from './world.ts'
import type { TestDatabase, World } from './world.ts'
import { NO_DOUBTS } from '../support.ts'

/** Three find every wrong form tried so far; more of them, for a longer look by hand: OPERATION_WORLDS=20. */
const WORLDS = Number(process.env['OPERATION_WORLDS'] ?? 3)
const OPERATIONS = 90
/** Asked page by page as well, which takes as many statements as the rest. */
const PAGED = 1

type Person = readonly [name: string, roles: readonly string[], more?: Partial<HandPerson>]
const PEOPLE: readonly Person[] = [
  ['own scope', ['near']],
  ['assigned scope', ['far']],
  ['two roles of one scope, one of which hides a field', ['near', 'nearer']],
  ['two scopes', ['near', 'far']],
  ['a narrow role beside one that sees all but some fields', ['all', 'near']],
  ['all records', ['all']],
  ['fields hidden, the time a record was opened among them', ['near_blind']],
  ['only some fields shown', ['far_few']],
  ['one role with few fields and one with few records', ['far_few', 'near_blind']],
  ['a type known only as the target of links', ['near_site']],
  ['some of the types', ['near_jobs']],
  ['all records of some of the types', ['all_jobs']],
  ['all of some types and a few of the others', ['all_jobs', 'far']],
  ['deletes in its own scope', ['near_writes']],
  ['deletes what it was given', ['far_writes']],
  ['deletes everything', ['all_writes']],
  ['deletes in one scope, reads in the other', ['near_writes', 'far']],
  ['gives work in its own scope', ['near_gives']],
  ['gives what it was given', ['far_gives']],
  ['gives all work', ['all_gives']],
  ['the owner of the account', [], { accountOwner: true }],
  ['the owner of the account with a role that deletes', ['near_writes'], { accountOwner: true }],
  ['a narrow role that sees the list of people', ['near'], { seesPeople: true }],
  ['nobody', []],
]

/** Every way of asking alone, and a world that needs them together. */
const WAYS: readonly (readonly [string, Limits])[] = [
  ['as it is asked', LIMITS],
  ['one by one and fetched', { ...LIMITS, oneByOne: 9 }],
  ['one by one, few changes', { ...LIMITS, changes: 25 }],
  ['all fetched', { ...LIMITS, changes: 0 }],
  ['all fetched, every record read', { ...LIMITS, changes: 0, lookedUp: -1 }],
  [
    'all walked, for the records',
    { ...LIMITS, changes: 0, fetched: { records: -1, changes: 0 }, lookedUp: 3 },
  ],
  [
    'all walked, for the changes',
    { ...LIMITS, changes: 0, fetched: { records: 1_000, changes: 0 } },
  ],
]

const HISTORY_MODELS = compileRecords(FILTER_DEFINITION)

interface Made {
  readonly world: World
  readonly small: ReturnType<typeof randomWorld>
  readonly me: string
  readonly operations: readonly HistoryOperation[]
}

let db: TestDatabase
let made: readonly Made[] = []

beforeAll(async () => {
  db = await openTestDatabase()
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const next = random(seed)
    const small = randomWorld(next)
    const world = await db.project(small.parties)
    await db.add(world, small.records, small.links, small.assignments)
    const people = { me: randomUUID(), colleague: randomUUID(), stranger: randomUUID() }
    const ids = Array.from(
      { length: OPERATIONS },
      (_v, i) =>
        `0190e000-${String(seed).padStart(4, '0')}-7000-8000-${String(i).padStart(12, '0')}`,
    )
    const { rows, operations } = randomHistory(next, small, people, ids)
    await addHistory(db.owner, world, rows, operations)
    made = [...made, { world, small, me: people.me, operations }]
  }
  await db.owner.query('analyze')
}, 240_000)
afterAll(() => db.close())

const plain = ({ id, records, actor, state, revertsId }: ListedOperation): ToldOperation => ({
  ...{ id, records, state, revertsId },
  actor: 'other' in actor ? 'other' : nameableId(actor),
})

describe('what is told is what was worked out by hand', () => {
  it.each(PEOPLE.map(([name, roles, more]) => ({ name, roles, more })))(
    '$name',
    async ({ roles, more = {} }) => {
      const totals = { told: 0, untold: 0, others: 0, partly: 0 }
      for (const [index, { world, small, me, operations }] of made.entries()) {
        const person: HandPerson = {
          ...{ roles, accountOwner: false, seesPeople: false, me: small.us, userId: me },
          ...more,
        }
        const { accountOwner } = person
        const viewer = {
          models: NO_DOUBTS,
          access: access(roles, { partyId: small.us, accountOwner, isMember: roles.length > 0 }),
          ...{ userId: me, people: person.seesPeople ? ('manager' as const) : null },
        }
        const expected = toldByHand(small, operations, person, accountOwner)
        const ask = async (page: OperationPage, limits: Limits): Promise<ToldOperation[]> => {
          const all = await db.inScope(world, (tx) =>
            askOperations(tx, viewer, page, world, limits),
          )
          return all.map(plain)
        }
        for (const [way, limits] of WAYS)
          expect(await ask({ limit: 100 }, limits), way).toEqual(expected)
        // the statement itself stays in the project, not only the policy of the tables
        const byOwner = await db.asOwner((tx) =>
          askOperations(tx, viewer, { limit: 100 }, world, { ...LIMITS, oneByOne: 9 }),
        )
        expect(byOwner.map(plain)).toEqual(expected)
        if (index < PAGED) {
          const byPage = { ...LIMITS, oneByOne: 9 }
          const pages: ToldOperation[] = []
          let page = await ask({ limit: 7 }, byPage)
          while (page.length > 0) {
            pages.push(...page)
            page = await ask({ limit: 7, before: page.at(-1)?.id }, byPage)
          }
          expect(pages).toEqual(expected)
        }

        const changed = new Map(
          operations.map(({ id, changes }) => [id, new Set(changes.map((c) => c.record.id)).size]),
        )
        totals.told += expected.length
        totals.untold += operations.length - expected.length
        totals.others += expected.filter(({ actor }) => actor === 'other').length
        totals.partly += expected.filter(
          ({ id, records }) => records < (changed.get(id) ?? 0),
        ).length
      }
      if (roles.length === 0 && more.accountOwner !== true) {
        expect(totals.told).toBe(0)
        return
      }
      expect(totals.told).toBeGreaterThan(20)
      expect(totals.untold).toBeGreaterThan(20)
      expect(totals.partly).toBeGreaterThan(10)
    },
  )
})

/** What stands in the history of a record, the newest first: which operation, where, and at which link. */
type Line = readonly [operation: string, path: string, link: string | undefined]

describe('the history of a record is what was worked out by hand', () => {
  it.each(PEOPLE.map(([name, roles, more]) => ({ name, roles, more })))(
    '$name',
    async ({ roles, more = {} }) => {
      const totals = { lines: 0, left: 0, past: 0, cut: 0 }
      for (const { world, small, me, operations } of made) {
        const person: HandPerson = {
          ...{ roles, accountOwner: false, seesPeople: false, me: small.us, userId: me },
          ...more,
        }
        const { accountOwner } = person
        const who = access(roles, { partyId: small.us, accountOwner, isMember: roles.length > 0 })
        const reader = { access: who, models: HISTORY_MODELS, userId: me, at: world }
        const [now, past] = [toldOf(small, person), toldOf(small, person, true)]
        const pageOf = (
          r: { type: string; id: string },
          page: HistoryPage,
        ): Promise<RecordHistory | 'unknown_page' | null> =>
          db.inScope(world, async (tx) => {
            const grant = who.record(r.type, 'read')
            return grant === null ? null : readHistory(tx, reader, grant, r.id, page)
          })
        /** Of each operation the records of which something is told, as the list counts them. */
        const counted = new Map<string, number>()
        for (const [index, r] of small.records.entries()) {
          const own = operations.flatMap(({ id, changes }) =>
            changes.filter((c) => c.record.id === r.id).map((c) => ({ id, c })),
          )
          const wanted = own.filter(({ c }) => past(c)).reverse()
          const expected = wanted.map(({ id, c }): Line => [id, c.path, c.link?.id])
          // a short page now and then: none of them ends where something is left out
          const limit = index % 4 === 0 ? 2 : 200
          const lines: Line[] = []
          let given = 0
          const said: PastOperation[] = []
          for (let before: string | undefined; ;) {
            const page = await pageOf(r, { limit, before })
            if (page === null || page === 'unknown_page') break
            said.push(...page.operations)
            const some = page.operations.flatMap(({ operationId, changes }) =>
              changes.map(({ path, link }): Line => [operationId, path, link]),
            )
            lines.push(...some)
            // the names of the page are those of its own changes, and of no other
            const own = wanted.slice(given, given + some.length).map(({ c }) => c)
            given += some.length
            const names = own.flatMap((c) => nameByHand(c) ?? [])
            // two rows may have stood in one place one after the other
            expect(new Set(page.fields.map(({ name }) => name['tr']))).toEqual(new Set(names))
            const places = page.fields.map((one) => [one.path, one.item, one.position].join())
            expect(new Set(places).size).toBe(places.length)
            for (const { path, item } of page.operations.flatMap(({ changes }) => changes))
              if (!path.startsWith('@'))
                expect(page.fields.some((one) => one.path === path && one.item === item)).toBe(true)
            const lists = page.fields.flatMap(({ list }) => list ?? [])
            expect(Object.keys(page.lists).toSorted()).toEqual([...new Set(lists)].toSorted())
            const opening = new Set(
              wanted.filter(({ c }) => c.path === '@created').map(({ id }) => id),
            )
            for (const { operationId, opened } of page.operations)
              if (opened === true) expect(opening.has(operationId)).toBe(true)
            const end = page.operations.at(-1)
            const goesOn = page.next !== null && wanted[given]?.id === end?.operationId
            if (goesOn && end !== undefined && opening.has(end.operationId)) {
              expect(end.opened).toBe(true)
              totals.cut += 1
            }
            if (page.next === null) break
            expect(some).toHaveLength(limit)
            before = page.next
          }
          expect(lines, `${r.type} ${r.id}`).toEqual(expected)
          for (const id of new Set(own.filter(({ c }) => now(c)).map((one) => one.id)))
            counted.set(id, (counted.get(id) ?? 0) + 1)
          for (const { operationId, actor } of said) {
            const done = operations.find(({ id }) => id === operationId)
            const isOther = actor !== null && 'other' in actor
            if (isOther) expect([me, small.us]).not.toContain(done?.actor)
          }
          totals.lines += lines.length
          totals.left += own.length - lines.length
          totals.past += wanted.filter(({ c }) => !now(c)).length
        }
        // the operations that stand in a history are those of the list, each with as many records
        const isOnRecords = new Map(operations.map(({ id, changes }) => [id, changes.length > 0]))
        const list = toldByHand(small, operations, person, accountOwner)
        const inList = list.filter(({ id, records }) => isOnRecords.get(id) === true && records > 0)
        expect(new Map(inList.map(({ id, records }) => [id, records]))).toEqual(
          new Map([...counted].filter(([id]) => inList.some((one) => one.id === id))),
        )
      }
      if (roles.length === 0 && more.accountOwner !== true) expect(totals.lines).toBe(0)
      else expect(Math.min(totals.lines, totals.left)).toBeGreaterThan(20)
      seenPast += totals.past
      cutOpenings += totals.cut
    },
  )

  it('and a link to a record that was deleted since was among them', () => {
    expect(seenPast).toBeGreaterThan(20)
    // and operations that opened a record and went on over the end of a page
    expect(cutOpenings).toBeGreaterThan(5)
  })
})
let seenPast = 0
let cutOpenings = 0

it.each(['far_writes', 'all_writes'])(
  '%s is told of undoings of what they are not told of',
  (role) => {
    const who = { roles: [role], accountOwner: false, seesPeople: false }
    const alone = made.flatMap(({ small, me, operations }) => {
      const undoes = new Map(operations.map(({ id, reverts }) => [id, reverts]))
      const told = toldByHand(small, operations, { ...who, me: small.us, userId: me }, false)
      return told.filter(({ id, revertsId }) => undoes.get(id) !== undefined && revertsId === null)
    })
    expect(alone.length).toBeGreaterThan(0)
  },
)

it('the worlds hold enough of every form, seen and not seen', () => {
  const forms = new Map<string, number>()
  const formOf = ({ path, item, link }: TestChange): string => {
    if (path.startsWith('@')) return path
    return [path.includes('.') ? 'part' : 'field', item && 'item', link && 'link'].join(' ')
  }
  for (const { operations } of made)
    for (const { changes } of operations)
      for (const c of changes) forms.set(formOf(c), (forms.get(formOf(c)) ?? 0) + 1)
  expect([...forms.keys()]).toHaveLength(9)
  for (const [form, n] of forms) expect(n, form).toBeGreaterThan(WORLDS / 2)
})
