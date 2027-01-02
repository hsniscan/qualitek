// What a person is given of the records of random worlds, against what is worked out in memory without the code under
// test (decision 0019 §7): which records, what each link shows and hides, whose name is told, which numbers of places
// are taken. And the canary: nothing of what is not given is anywhere in the answers.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exportRows } from '../../src/index.ts'
import type { ReadCell, ReadRecord } from '../../src/index.ts'
import { rulesOf } from './by-hand.ts'
import type { NarrowScope, SmallWorld } from './by-hand.ts'
import { TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { random, randomWorld } from './random-world.ts'
import type { Random } from './random-world.ts'
import {
  access,
  addChanges,
  addPeople,
  COMPILED,
  MODELS,
  nameParty,
  readAll,
  setPeople,
} from './read-world.ts'
import type { Asking, Change, Hands } from './read-world.ts'
import { link, openTestDatabase } from './world.ts'
import type { TestDatabase, TestLink, TestRecord, World } from './world.ts'

const WORLDS = 14

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

/** Links of READ_DEFINITION from these types, the type each points to, and whether it has places. */
const LINKS: Readonly<Record<string, readonly (readonly [string, TypeName, boolean])[]>> = {
  job: [
    ['doc', 'doc', false],
    ['draft', 'doc', false],
    ['origin', 'job', false],
    ['crew', 'person', false],
    ['places', 'person', true],
  ],
  call: [['jobs', 'job', false]],
  sheet: [['jobs', 'job', false]],
  card: [['person', 'person', false]],
  spot: [['person', 'person', false]],
  doc: [['proofs', 'proof', false]],
  person: [],
  proof: [],
}
/** The party field of each type that has one. */
const PARTY_FIELD: Readonly<Record<string, string>> = {
  ...{ job: 'owner', call: 'sender', sheet: 'author', person: 'employer', doc: 'holder' },
  spot: 'owner',
}
/** Closed where records of others are in it. */
const FILE_FIELD: Readonly<Record<string, string>> = {
  ...{ card: 'scan', sheet: 'scan', person: 'photo' },
}

interface TestPerson {
  readonly id: string
  readonly name: string
  readonly party: string | null
}

interface Peopled extends SmallWorld {
  readonly us: string
  readonly people: readonly TestPerson[]
  readonly hands: readonly Hands[]
  readonly changes: readonly Change[]
  /** Job -> the person its field names. */
  readonly uploader: ReadonlyMap<string, string>
}

/** The random world with who did what in it, and links with places. */
function peopled(next: Random): Peopled {
  const small = randomWorld(next)
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const parties = [...small.parties.map(({ id }) => id), null]
  const people = Array.from({ length: 9 }, (_v, n) => ({
    ...{ id: randomUUID(), name: `KİŞİ<${String(n)}>${randomUUID()}` },
    party: n < 2 ? small.us : pick(parties),
  }))
  const someone = (): string => pick(people).id
  const hands = small.records.map(({ id }) => ({
    ...{ record: id, created: someone(), updated: someone() },
  }))
  const changes = small.records.flatMap((r, n) =>
    Array.from({ length: Math.floor(next() * 5) }, () => ({
      ...{ record: r, party: pick(parties) },
      by: next() < 0.6 ? (hands[n]?.updated ?? '') : someone(),
    })),
  )
  const jobs = small.records.filter(({ type }) => type === 'job')
  const uploader = new Map(jobs.filter(() => next() < 0.8).map(({ id }) => [id, someone()]))
  const persons = small.records.filter(({ type }) => type === 'person')
  const places = jobs.flatMap((job) =>
    [0, 1, 2, 3].flatMap((position) => [
      ...(next() < 0.6 ? [link(job, 'places', pick(persons), { position })] : []),
      ...(next() < 0.2 ? [link(job, 'places', pick(persons), { position, deleted: true })] : []),
    ]),
  )
  const records = small.records.map((r) => {
    const [party, file] = [PARTY_FIELD[r.type], FILE_FIELD[r.type]]
    const by = uploader.get(r.id)
    return {
      ...r,
      key: `${r.type}<${r.id}>`,
      data: {
        ...(party === undefined || r.party === null ? {} : { [party]: r.party }),
        ...(file === undefined ? {} : { [file]: `DOSYA<${r.id}>` }),
        ...(by === undefined ? {} : { uploader: by }),
        ...(r.type === 'job' ? { note: `NOT<${r.id}>` } : {}),
      },
    }
  })
  const links = [...small.links, ...places].map((l) => ({
    ...l,
    through: { remark: `BAĞ<${l.id}>`, outcome: `BAĞ<${l.id}>` },
  }))
  return { ...small, records, links, people, hands, changes, uploader }
}

interface Case {
  readonly at: Peopled
  readonly me: TestPerson
  /** The scopes of a narrow person; null: sees every record of every type. */
  readonly scopes: readonly NarrowScope[] | null
  /** Another role reads every record: a file names it where a link points to it, and says no more (decision 0014 §9). */
  readonly isNamed: boolean
}

const byId = <T extends { readonly id: string }>(all: readonly T[]): ReadonlyMap<string, T> =>
  new Map(all.map((one) => [one.id, one]))

/** The rules of the decision, on the lists of the world. */
function byHand({ at, me, scopes, isNamed: isEachNamed }: Case): {
  readonly sees: (r: TestRecord) => boolean
  readonly expected: (r: TestRecord) => Readonly<Record<string, unknown>>
  readonly closed: (r: TestRecord) => readonly string[]
} {
  const rules = rulesOf(at, at.us)
  const [records, people] = [byId(at.records), byId(at.people)]
  const hands = new Map(at.hands.map((h) => [h.record, h]))
  const openings = (r: TestRecord): readonly { readonly whole: boolean }[] =>
    (scopes ?? []).flatMap((scope) =>
      rules[r.type as TypeName][scope](r).filter((way) => way !== false),
    )
  const sees = (r: TestRecord): boolean => !r.deleted && (scopes === null || openings(r).length > 0)

  /** `party`: the company the work was done for; undefined: it is asked of the membership. */
  const person = (id: string | undefined, party?: string | null): unknown => {
    const who = id === undefined ? undefined : people.get(id)
    if (who === undefined) return null
    const forUs = (party === undefined ? who.party : party) === at.us
    const isNamed = scopes === null || who.id === me.id || forUs
    return isNamed ? { id: who.id, name: who.name } : { other: true }
  }
  const lastFor = (r: TestRecord, by: string): string | null =>
    at.changes.findLast((c) => c.record.id === r.id && c.by === by)?.party ?? null

  const cell = (r: TestRecord, field: string, to: TypeName, hasPlaces: boolean): unknown => {
    const live = at.links
      .filter((l) => !l.deleted && l.from === r.id && l.field === field)
      .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))
      .map((l) => ({ l, target: records.get(l.to) as TestRecord }))
    const shown = live.filter(
      ({ target }) => target.type === to && (isEachNamed ? !target.deleted : sees(target)),
    )
    const rest = live.filter((one) => !shown.includes(one))
    const gone = rest.filter(
      ({ target }) => (scopes === null || isEachNamed) && target.type === to && target.deleted,
    )
    const extra = (l: TestLink): object => {
      if (field === 'crew') return { through: { hours: null, remark: `BAĞ<${l.id}>` } }
      return r.type === 'sheet' ? { through: { outcome: `BAĞ<${l.id}>` } } : {}
    }
    return {
      items: shown.map(({ l, target: { id, key } }) => ({
        ...{ link: l.id, id, key, label: key, ...extra(l) },
        ...(hasPlaces ? { slot: l.position } : {}),
      })),
      hasHidden: gone.length < rest.length,
      ...(gone.length > 0 ? { hasDeleted: true } : {}),
      ...(hasPlaces ? { hiddenSlots: rest.map(({ l }) => l.position) } : {}),
    }
  }

  return {
    sees,
    closed: (r) => {
      const file = FILE_FIELD[r.type]
      const isOpen = scopes === null || openings(r).some(({ whole }) => whole)
      return file === undefined || isOpen ? [] : [file]
    },
    expected: (r) => {
      const { created, updated } = hands.get(r.id) ?? {}
      const party = PARTY_FIELD[r.type]
      const owner = r.party === null ? null : { id: r.party, name: `FİRMA<${r.party}>` }
      return {
        created_by: person(created, r.created),
        updated_by: person(updated, updated === undefined ? null : lastFor(r, updated)),
        ...(party === undefined ? {} : { [party]: owner }),
        ...(r.type === 'job'
          ? { uploader: person(at.uploader.get(r.id)), note: `NOT<${r.id}>` }
          : {}),
        ...Object.fromEntries(
          (LINKS[r.type] ?? []).map(([field, to, hasPlaces]) => [
            field,
            cell(r, field, to, hasPlaces),
          ]),
        ),
      }
    },
  }
}

type Totals = Record<
  'seen' | 'unseen' | 'items' | 'hidden' | 'deleted' | 'places' | 'closed' | 'others' | 'named',
  number
>

type Given = readonly Omit<ReadRecord, 'version'>[]
type ReadBy = (...asked: Parameters<typeof readAll>) => Promise<Given>

/** The rows of a file: the same rules, asked of the roles that export. */
const exportAll: ReadBy = async (tx, at, { access: own, userId }, [type, ids]) => {
  const grant = own.record(type, 'export')
  if (grant === null) return []
  const columns = Object.keys(READ_FIELDS(type, grant.permits))
  const read = await exportRows(tx, { access: own, models: MODELS, userId, at }, grant, {
    ...{ ids, columns },
  })
  if (!read.ok) throw new Error(read.code)
  return read.rows.map(({ row }) => row)
}
const READ_FIELDS = (
  type: string,
  permits: readonly { readonly visible: ReadonlySet<string> }[],
): Readonly<Record<string, true>> =>
  Object.fromEntries(
    [...(COMPILED.types.get(type)?.fields ?? [])]
      .filter(([name]) => name !== 'id' && permits.some(({ visible }) => visible.has(name)))
      .filter(([name]) => COMPILED.steps(type, name) !== undefined)
      .map(([name]) => [name, true]),
  )

async function compare(
  world: World,
  given: Case,
  who: Asking,
  totals: Totals,
  read: ReadBy,
): Promise<string> {
  const { at } = given
  const { sees, expected, closed } = byHand(given)
  const all: Given[] = []
  for (const type of TYPES) {
    const of = at.records.filter((r) => r.type === type)
    const ids = of.map(({ id }) => id)
    const rows = await db.inScope(world, (tx) => read(tx, world, who, [type, ids]))
    all.push(rows)
    const seen = of.filter(sees)
    expect(rows.map(({ id }) => id)).toEqual(seen.map(({ id }) => id))
    totals.seen += seen.length
    totals.unseen += of.length - seen.length
    for (const [n, r] of seen.entries()) {
      const { key, values = {}, closed: shut } = rows[n] ?? {}
      expect(key).toBe(r.key)
      expect(shut, r.key).toEqual(closed(r))
      const wanted = expected(r)
      const own = Object.fromEntries(Object.keys(wanted).map((name) => [name, values[name]]))
      expect(own, r.key).toEqual(wanted)
      count(totals, wanted, closed(r))
    }
  }
  return JSON.stringify(all)
}

function count(
  totals: Totals,
  wanted: Readonly<Record<string, unknown>>,
  closed: readonly string[],
): void {
  totals.closed += closed.length
  for (const value of Object.values(wanted)) {
    if (typeof value !== 'object' || value === null) continue
    if ('other' in value) totals.others += 1
    if ('name' in value) totals.named += 1
    if (!('items' in value)) continue
    const { items, hasHidden, hasDeleted, hiddenSlots = [] } = value as ReadCell
    totals.items += items.length
    totals.hidden += hasHidden ? 1 : 0
    totals.deleted += hasDeleted === true ? 1 : 0
    totals.places += hiddenSlots.length
  }
}

/** Neither a record that is not seen, nor who works for others, nor what a link to a hidden record carries. */
function nothingOfTheRest(at: Peopled, text: string, scopes: Case['scopes'], given: Case): void {
  const { sees, closed } = byHand(given)
  const records = byId(at.records)
  for (const r of at.records) {
    if (sees(r)) {
      if (closed(r).length > 0) expect(text).not.toContain(`DOSYA<${r.id}>`)
      continue
    }
    if (given.isNamed) expect(text).not.toContain(`NOT<${r.id}>`)
    else expect(text.includes(r.id), r.key).toBe(false)
  }
  for (const l of at.links)
    if (l.deleted || (!given.isNamed && !sees(records.get(l.to) as TestRecord)))
      expect(text.includes(l.id), 'a link that is not told').toBe(false)
  if (scopes === null) return
  // who did nothing for our company that is told: neither name nor id
  const told = new Set(
    at.records
      .filter(sees)
      .flatMap((r) =>
        Object.values(byHand(given).expected(r)).flatMap((value) =>
          typeof value === 'object' && value !== null && 'name' in value && 'id' in value
            ? [value.id]
            : [],
        ),
      ),
  )
  for (const { id, name } of at.people)
    if (!told.has(id)) {
      expect(text.includes(id), name).toBe(false)
      expect(text.includes(name), name).toBe(false)
    }
}

const PEOPLE: readonly (readonly [
  string,
  readonly string[],
  readonly NarrowScope[] | null,
  ReadBy,
])[] = [
  ['own scope', ['near'], ['own'], readAll],
  ['assigned scope', ['far'], ['assigned'], readAll],
  ['both', ['near', 'far'], ['own', 'assigned'], readAll],
  ['every record', ['all'], null, readAll],
  // the second role reads every record and exports none: nothing of what it shows is in the file
  ['a file of their own scope', ['near', 'all_gives'], ['own'], exportAll],
  ['a file of both', ['near', 'far', 'all_gives'], ['own', 'assigned'], exportAll],
  ['a file of every record', ['all'], null, exportAll],
]

describe('what is given is what the decision says', () => {
  it.each(PEOPLE)('%s', async (name, roles, scopes, read) => {
    const totals: Totals = {
      ...{ seen: 0, unseen: 0, items: 0, hidden: 0, deleted: 0, places: 0, closed: 0 },
      ...{ others: 0, named: 0 },
    }
    for (let seed = 1; seed <= WORLDS; seed += 1) {
      const at = peopled(random(seed * 6_151))
      const world = await db.project(at.parties)
      for (const { id } of at.parties) await nameParty(db.owner, id, `p${id}`, `FİRMA<${id}>`)
      await addPeople(db.owner, world, at.people)
      await db.add(world, at.records, at.links, at.assignments)
      await setPeople(db.owner, at.hands)
      await addChanges(db.owner, world, at.changes)
      const me = at.people[0] as TestPerson
      const who = { access: access(roles, { partyId: at.us }), userId: me.id }
      const isNamed = scopes !== null && read === exportAll
      const given = { at, me, scopes, isNamed }
      nothingOfTheRest(at, await compare(world, given, who, totals, read), scopes, given)
    }
    // the worlds had something of each to find
    const isFile = scopes !== null && read === exportAll
    const never = scopes === null ? ['others', 'closed'] : isFile ? [] : ['deleted']
    for (const [what, n] of Object.entries(totals))
      if (never.includes(what)) expect(n, `${name}: ${what}`).toBe(0)
      else expect(n, `${name}: ${what}`).toBeGreaterThan(5)
  })
})
