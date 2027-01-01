// Several subcontractors, NDT and inspection companies in one project, on the ready packages (decision 0020): in random
// worlds with deleted records, removed links and work that was taken back, what each narrow role is given is what the
// sentences of the decision say (packages-by-hand.ts), and nothing of any other record is anywhere in it. The same of
// the list of operations: each change made alone is told to whom the sentences say.
import { randomUUID } from 'node:crypto'
import { sql } from '@qualitek/db/query'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { askOperations, LIMITS } from '../../src/access/operation-list.ts'
import {
  checkStep,
  checkUpdate,
  effectiveAccess,
  recordParties,
  rowFilter,
  writeChange,
} from '../../src/index.ts'
import type { Access, ChangePlace, LinkCell } from '../../src/index.ts'
import { NO_DOUBTS, person } from '../support.ts'
import type { SmallWorld } from './by-hand.ts'
import { addHistory } from './history.ts'
import type { HistoryOperation } from './history.ts'
import { byHand, CLOSED_OF_SPOOL, ONLY_LINKED } from './packages-by-hand.ts'
import type { ByHand, NarrowRole, Seen, ToldChange } from './packages-by-hand.ts'
import { READY } from './packages-world.ts'
import { random } from './random-world.ts'
import type { Random } from './random-world.ts'
import { askList, readRecords } from './reader.ts'
import { assignment, link, openTestDatabase, record, rowsOf } from './world.ts'
import type { TestDatabase, TestLink, TestRecord, World } from './world.ts'

const WORLDS = 12
const RECORDS_OF_A_TYPE = 6

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

type Link = readonly [from: string, field: string, to: string]
/** Every link field of the packages between these types, as they are written there; how many each record has at most. */
const LINKS: readonly (readonly [...Link, most: number])[] = [
  ['weld', 'iso', 'isometric', 1],
  ['weld', 'spool', 'spool', 1],
  ['weld', 'line', 'line', 1],
  ['weld', 'wps', 'wps', 1],
  ['weld', 'welders', 'welder', 3],
  ['weld', 'test_package', 'test_package', 1],
  ['isometric', 'line', 'line', 1],
  ['spool', 'iso', 'isometric', 1],
  ['wps', 'pqrs', 'pqr', 2],
  ['welder', 'qualified_wps', 'wps', 2],
  ['qualification', 'welder', 'welder', 1],
  ['qualification', 'wpqt_request', 'wpqt_request', 1],
  ['wpqt_request', 'welder', 'welder', 1],
  ['wpqt_request', 'wps', 'wps', 1],
  ['wpqt_result', 'request', 'wpqt_request', 1],
  ['wpqt_coupon', 'request', 'wpqt_request', 1],
  ['tp_document', 'test_package', 'test_package', 1],
  ['ndt_request', 'welds', 'weld', 3],
  ['ndt_report', 'welds', 'weld', 3],
  ['ndt_report', 'request', 'ndt_request', 1],
  ['punch_item', 'test_package', 'test_package', 1],
  ['punch_item', 'iso', 'isometric', 1],
  ['punch_item', 'raised_by', 'staff', 1],
  ['punch_item', 'closed_by', 'staff', 1],
  ['ncr', 'iso', 'isometric', 1],
  ['ncr', 'line', 'line', 1],
]
const TYPES = [...new Set(LINKS.flatMap(([from, , to]) => [from, to]))]

const KINDS = {
  main: 'main_contractor',
  subA: 'subcontractor',
  subB: 'subcontractor',
  subC: 'subcontractor',
  lab: 'third_party',
  inspector: 'third_party',
} as const
type PartyName = keyof typeof KINDS
type IdOf = Readonly<Record<PartyName, string>>

function randomPackages(next: Random): SmallWorld & { readonly idOf: IdOf } {
  const names = Object.keys(KINDS) as PartyName[]
  const idOf = Object.fromEntries(names.map((name) => [name, randomUUID()])) as IdOf
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const party = (): string | null => {
    const name = pick([...names, 'subA', 'subB', null] as const)
    return name === null ? null : idOf[name]
  }
  const records = TYPES.flatMap((type) =>
    Array.from({ length: RECORDS_OF_A_TYPE }, (_v, n) => {
      const key = `${type}-${String(n)}-`
      const fields = [...(READY.types.get(type)?.fields ?? [])]
      const plain = fields.filter(([, { kind }]) => kind === 'value')
      return record(type, {
        ...{ key: `<${key}>`, party: party(), second: party(), created: party() },
        data: Object.fromEntries(plain.map(([name]) => [name, `<${key}:${name}>`])),
        deleted: next() < 0.12,
      })
    }),
  )
  const links = LINKS.flatMap(([from, field, to, most]) =>
    records
      .filter((r) => r.type === from)
      .flatMap((r) =>
        Array.from({ length: Math.ceil(next() * (most + 0.2)) }, (_v, position) =>
          link(r, field, pick(records.filter((t) => t.type === to)), {
            position,
            deleted: next() < 0.12,
          }),
        ).slice(0, most),
      ),
  )
  const assignments = records.flatMap((r) =>
    names.flatMap((name) => [
      ...(next() < 0.15 ? [assignment(r, idOf[name])] : []),
      ...(next() < 0.1 ? [assignment(r, idOf[name], { deleted: true })] : []),
    ]),
  )
  return {
    parties: names.map((name) => ({ id: idOf[name], kind: KINDS[name] })),
    ...{ records, links, assignments, idOf },
  }
}

/** One role after another; nothing is closed that one of them shows. */
function together(rules: ByHand, roles: readonly NarrowRole[], r: TestRecord): Seen | null {
  if (r.deleted) return null
  const seen = roles.flatMap((role) => rules.rules[role][r.type]?.(r) ?? [])
  if (seen.length === 0) return null
  return { closed: seen.some(({ closed }) => closed.length === 0) ? [] : CLOSED_OF_SPOOL }
}

const PEOPLE: readonly (readonly [string, readonly NarrowRole[], PartyName])[] = [
  ['a subcontractor', ['subcon_quality'], 'subA'],
  ['another subcontractor', ['subcon_quality'], 'subB'],
  ['an NDT company', ['ndt_contractor'], 'lab'],
  ['an inspection company', ['third_party'], 'inspector'],
  ['a company that does both', ['ndt_contractor', 'third_party'], 'lab'],
  ['a subcontractor that does its own NDT', ['subcon_quality', 'ndt_contractor'], 'subB'],
]

interface Case {
  readonly small: SmallWorld
  readonly world: World
  readonly who: Access
  readonly roles: readonly NarrowRole[]
  readonly rules: ByHand
  readonly label: string
}

describe('what a narrow role is given is what the decision says', () => {
  it.each(PEOPLE)('%s', async (_name, roles, name) => {
    const totals = { seen: 0, unseen: 0, closed: 0, cells: 0, hidden: 0, asked: 0, refused: 0 }
    const operations = { told: 0, untold: 0, links: 0, given: 0 }
    for (let seed = 1; seed <= WORLDS; seed += 1) {
      const small = randomPackages(random(seed * 7919))
      const world = await db.project(small.parties)
      await db.add(world, small.records, small.links, small.assignments)
      const partyId = small.idOf[name]
      const who = effectiveAccess(READY, person(roles, { partyId }))
      const label = `world ${String(seed)}`
      const at: Case = { small, world, who, roles, rules: byHand(small, partyId), label }
      const text = await rowsAndCells(at, totals)
      nothingOfTheRest(at, text)
      await askedThroughLinks(at, totals, random(seed))
      await workOf(at, totals)
      await operationsOf(at, operations)
    }
    // the worlds had something of each to find; only a spool is closed in part, and an inspection company reads no weld
    // or punch that is not its work
    const without = [
      ...(roles.includes('subcon_quality') ? [] : ['closed']),
      ...(roles.length === 1 && roles[0] === 'third_party' ? ['refused'] : []),
    ]
    for (const [what, n] of Object.entries(operations))
      // only an inspection company has work given to it, and a subcontractor what it owns of the same types
      expect(n, what).toBeGreaterThan(5)
    for (const [what, n] of Object.entries(totals))
      if (without.includes(what)) expect(n, what).toBe(0)
      else expect(n, what).toBeGreaterThan(5)
  })
})

type Totals = Record<
  'seen' | 'unseen' | 'closed' | 'cells' | 'hidden' | 'asked' | 'refused',
  number
>

const seenBy = ({ rules, roles }: Case, r: TestRecord): Seen | null => together(rules, roles, r)
const listed = ({ roles, rules }: Case, type: string): boolean =>
  roles.some((role) => type in rules.rules[role] && !ONLY_LINKED[role].includes(type))

/** The rows of every type, the fields closed on them and the records in their links; returns all of it as text. */
async function rowsAndCells(at: Case, totals: Totals): Promise<string> {
  const { small, world, who, label } = at
  const given: unknown[] = []
  for (const type of READY.types.keys()) {
    const rows = await db.inScope(world, (tx) => readRecords(tx, world, who, type))
    given.push(rows)
    const of = small.records.filter((r) => r.type === type)
    const expected = listed(at, type) ? of.filter((r) => seenBy(at, r) !== null) : []
    const names = expected.map(({ key }) => key).sort()
    expect(rows.map(({ key }) => key).sort(), `${label}, ${type}`).toEqual(names)
    totals.seen += expected.length
    totals.unseen += of.length - expected.length
    for (const row of rows) {
      const r = expected.find(({ id }) => id === row.id) as TestRecord
      const closed = seenBy(at, r)?.closed ?? []
      expect(row.closed.toSorted(), `${label}, ${r.key}`).toEqual([...closed].sort())
      totals.closed += closed.length === 0 ? 0 : 1
      for (const [from, field] of LINKS) {
        if (from !== type || !(field in row.values)) continue
        const cell = row.values[field] as LinkCell
        const wanted = cellByHand(at, r, field)
        expect(
          [cell.items.map(({ key }) => key).sort(), cell.hasHidden],
          `${label}, ${r.key}.${field}`,
        ).toEqual(wanted)
        totals.cells += cell.items.length
        totals.hidden += cell.hasHidden ? 1 : 0
      }
    }
  }
  return JSON.stringify(given)
}

function cellByHand(at: Case, r: TestRecord, field: string): [string[], boolean] {
  const { small, who } = at
  const targets = small.links
    .filter((l) => !l.deleted && l.from === r.id && l.field === field)
    .map((l) => small.records.find(({ id }) => id === l.to) as TestRecord)
  const type = targets[0]?.type
  if (type === undefined) return [[], false]
  // the reader of the tests does not ask whether a target still stands when the role reads none of its type
  const there = who.reference(type) === null ? targets : targets.filter((t) => !t.deleted)
  const seen = there.filter((t) => seenBy(at, t) !== null)
  return [seen.map(({ key }) => key).sort(), seen.length < there.length]
}

/** Neither the id nor the key nor any value of a record that is not theirs. */
function nothingOfTheRest(at: Case, text: string): void {
  for (const r of at.small.records) {
    if (seenBy(at, r) !== null) continue
    expect(text.includes(r.id), `${at.label}: the id of ${r.key}`).toBe(false)
    expect(text.includes(r.key.slice(0, -1)), `${at.label}: ${r.key}`).toBe(false)
  }
  for (const r of at.small.records)
    for (const field of seenBy(at, r)?.closed ?? [])
      expect(text, at.label).not.toContain(`${r.key.slice(0, -1)}:${field}>`)
}

/** A record that is not seen is not found by filtering the list of a seen type by the link to it either. */
async function askedThroughLinks(at: Case, totals: Totals, next: Random): Promise<void> {
  const { small, world, who, label } = at
  for (const [from, field, to] of LINKS) {
    const all = small.records.filter((r) => r.type === to)
    const target = all[Math.floor(next() * all.length)] as TestRecord
    const found = await db.inScope(world, (tx) =>
      askList(tx, world, who, [from, field], { is: target.key }),
    )
    if (found === null) continue
    const naming = small.records.filter(
      (r) =>
        r.type === from &&
        seenBy(at, r) !== null &&
        small.links.some(
          (l) => !l.deleted && l.from === r.id && l.field === field && l.to === target.id,
        ),
    )
    const expected = seenBy(at, target) === null ? [] : naming.map(({ key }) => key).sort()
    expect(found.toSorted(), `${label}, ${from}.${field} is ${target.key}`).toEqual(expected)
    totals.asked += expected.length + (expected.length < naming.length ? 1 : 0)
  }
}

/** Changing a record and sending its step: on the own work only, however the record came to be seen. */
async function workOf(at: Case, totals: Totals): Promise<void> {
  const { small, world, who, roles, rules, label } = at
  for (const type of ['weld', 'punch_item', 'ndt_request']) {
    const [read, step, update] = [
      who.record(type, 'read'),
      who.step(type),
      who.record(type, 'update'),
    ]
    if (read === null || step === null) continue
    const marks = rowFilter(read, world)
    const [forStep, forUpdate] = [
      recordParties(step, world),
      update && recordParties(update, world),
    ]
    const rows = await db.inScope(world, (tx) =>
      rowsOf<{ id: string; marks: unknown; step: unknown; update: unknown }>(
        tx,
        sql`select r.id, ${marks.marks('r')} as marks, ${forStep.parties('r')} as step,
                   ${forUpdate === null ? sql`null` : forUpdate.parties('r')} as update
              from record r where ${marks.covers('r')}`,
      ),
    )
    for (const row of rows) {
      const r = small.records.find(({ id }) => id === row.id) as TestRecord
      const target = { marks: marks.marksOf(row.marks, r.id) }
      // each role asked alone: the duty of one and the work of the other are not put together
      for (const role of roles) {
        const duty = [role]
        const answer = checkStep(who, step, duty, {
          ...target,
          parties: forStep.partiesOf(row.step, r.id),
        })
        const may = rules.rules[role][type]?.(r) != null && rules.works(role, r)
        expect(answer.ok ? 'ok' : answer.code, `${label}, ${role}, step of ${r.key}`).toBe(
          may ? 'ok' : 'forbidden',
        )
        totals.refused += may ? 0 : 1
      }
      if (forUpdate === null) continue
      const parties = forUpdate.partiesOf(row.update, r.id)
      const field = type === 'weld' ? 'weld_date' : 'description'
      const answer = checkUpdate(who, type, { ...target, parties }, { [field]: 'x' })
      const may = roles.some(
        (role) =>
          (READY.roles.get(role)?.records.get(type)?.actions.has('update') ?? false) &&
          rules.works(role, r),
      )
      expect(answer.ok, `${label}, update of ${r.key}`).toBe(may)
    }
  }
}

/** The projects with a history so far: an id belongs to one operation of the whole database. */
let histories = 0

/** Every record given back from the bin and opened, every link made and all work given, each by an operation. */
async function operationsOf(at: Case, totals: Record<string, number>): Promise<void> {
  const { small, world, who, roles, rules, label } = at
  histories += 1
  const byId = new Map(small.records.map((r) => [r.id, r]))
  const made: { place: ChangePlace; told: ToldChange; link?: TestLink; after: unknown }[] = [
    ...small.records.flatMap((r) => [
      { place: { at: 'deleted' } as const, told: { record: r, path: '@deleted' }, after: false },
      { place: { at: 'created' } as const, told: { record: r, path: '@created' }, after: true },
    ]),
    ...small.links.map((l) => ({
      place: { at: 'link', field: l.field, linkId: l.id } as const,
      told: {
        ...{ record: byId.get(l.from) as TestRecord, path: l.field },
        target: byId.get(l.to) as TestRecord,
      },
      ...{ link: l, after: { id: l.to, position: l.position } },
    })),
    ...small.assignments.map((a) => ({
      place: { at: 'assignment', assignmentId: a.id } as const,
      told: { record: byId.get(a.record) as TestRecord, path: '@assigned_party', party: a.party },
      after: a.party,
    })),
  ]
  const operations = made.map(({ place, told, link: l, after }, n): HistoryOperation => {
    const { path, item } = writeChange(place)
    const change = { record: told.record, path, item, link: l ?? null, party: told.party ?? null }
    const id = `0190c000-${String(histories).padStart(4, '0')}-7000-8000-${String(n).padStart(12, '0')}`
    const by = { actor: world.userId, party: null }
    return {
      ...{ id, kind: 'edit', ...by },
      changes: [{ ...change, before: path === '@deleted' ? true : null, after }],
    }
  })
  await addHistory(db.owner, world, [], operations)
  const expected = made.flatMap(({ told }, n) => (rules.tells(roles, told) ? [n] : [])).reverse()
  const viewer = { access: who, people: null, models: NO_DOUBTS, userId: randomUUID() }
  for (const limits of [
    LIMITS,
    { ...LIMITS, changes: 0 },
    { ...LIMITS, changes: 0, fetched: { records: -1, changes: 0 }, lookedUp: 3 },
  ]) {
    const seen = await db.inScope(world, (tx) =>
      askOperations(tx, viewer, { limit: 1_000 }, world, limits),
    )
    const numbers = seen.map(({ id }) => Number(id.slice(-12)))
    const name = (n: number): string =>
      `${made[n]?.told.record.key ?? ''} ${made[n]?.told.path ?? ''}`
    expect(numbers.map(name), label).toEqual(expected.map(name))
    expect(numbers, label).toEqual(expected)
  }
  totals['told'] = (totals['told'] ?? 0) + expected.length
  totals['untold'] = (totals['untold'] ?? 0) + made.length - expected.length
  const count = (test: (told: ToldChange) => boolean): number =>
    expected.filter((n) => made[n] !== undefined && test(made[n].told)).length
  totals['links'] = (totals['links'] ?? 0) + count(({ target }) => target !== undefined)
  totals['given'] = (totals['given'] ?? 0) + count(({ party }) => party !== undefined)
}
