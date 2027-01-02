// What a file says to whoever brings it back, and who chooses its rows, on random worlds and random roles (decision 0035
// §2, §4). Nothing expected here comes from the code under test: what a person sees whole is worked out from the answers
// of the reading of records, theirs beside that of the account owner, and whom a filter may find from the file itself.
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  exportRows,
  listIds,
  readRecords,
  seenPaths,
} from '../../src/index.ts'
import type { Access, CompiledAccess } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, person, role } from '../support.ts'
import { TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import { random, randomWorld } from './random-world.ts'
import type { Random } from './random-world.ts'
import {
  addChanges,
  addPeople,
  addRows,
  nameParty,
  READ_DEFINITION,
  setPeople,
} from './read-world.ts'
import { link, openTestDatabase } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

const WORLDS = 8
const PEOPLE = 9

/** People in every part of a field: in a group, in a table and on a link. */
const DEFINITION = change(
  READ_DEFINITION,
  { at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'who'], set: f('user') },
  { at: ['record_types', 'job', 'fields', 'readings', 'columns', 'who'], set: f('user') },
  { at: ['record_types', 'job', 'fields', 'crew', 'through', 'who'], set: f('user') },
)
const MODELS = compileRecords(DEFINITION)

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

interface Filled {
  readonly world: World
  readonly us: string
  readonly records: readonly TestRecord[]
  readonly people: readonly { readonly id: string; readonly party: string | null }[]
}

async function filled(next: Random): Promise<Filled> {
  const small = randomWorld(next)
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const parties = [...small.parties.map(({ id }) => id), null]
  const people = Array.from({ length: PEOPLE }, (_v, n) => ({
    ...{ id: randomUUID(), name: `KİŞİ ${String(n)}` },
    party: n < 3 ? small.us : pick(parties),
  }))
  const someone = (): string => pick(people).id
  const maybe = (name: string, value: unknown): object => (next() < 0.7 ? { [name]: value } : {})
  const records = small.records.map((r) => ({
    ...r,
    data:
      r.type !== 'job'
        ? { ...maybe('title', r.id), ...maybe('scan', r.id), ...maybe('photo', r.id) }
        : {
            ...{ ...maybe('note', r.id), ...maybe('cost', 5), ...maybe('uploader', someone()) },
            checks: {
              k1: { ...maybe('result', 'iyi'), ...maybe('who', someone()) },
              k2: { ...maybe('reason', r.id), ...maybe('who', someone()) },
            },
          },
  }))
  const jobs = records.filter(({ type }) => type === 'job')
  const persons = records.filter(({ type }) => type === 'person')
  const places = jobs.flatMap((job) =>
    [0, 1, 2].flatMap((position) =>
      next() < 0.6 ? [link(job, 'places', pick(persons), { position })] : [],
    ),
  )
  const links = [...small.links, ...places].map((l) => ({
    ...l,
    through: { remark: l.id, outcome: l.id, ...maybe('hours', 2), ...maybe('who', someone()) },
  }))

  const world = await db.project(small.parties)
  for (const { id } of small.parties) await nameParty(db.owner, id, `p${id}`, `FİRMA ${id}`)
  await addPeople(db.owner, world, people)
  await db.add(world, records, links, small.assignments)
  await addRows(
    db.owner,
    world,
    jobs.flatMap(({ id: job }) =>
      Array.from({ length: Math.floor(next() * 3) }, (_v, position) => ({
        ...{ record: job, field: 'readings', key: randomUUID(), position },
        data: { point: 'P', ...maybe('value', 3), ...maybe('who', someone()) },
      })),
    ),
  )
  const hands = records.map(({ id }) => ({ record: id, created: someone(), updated: someone() }))
  await setPeople(db.owner, hands)
  await addChanges(
    db.owner,
    world,
    records.flatMap((record, n) =>
      next() < 0.7 ? [{ record, by: hands[n]?.updated ?? '', party: pick(parties) }] : [],
    ),
  )
  return { world, us: small.us, records, people }
}

/** What a role may hide here; the parts of a group, of a table and of a link among them. */
const HIDEABLE: Readonly<Partial<Record<TypeName, readonly string[]>>> = {
  job: [
    ...['note', 'uploader', 'doc', 'created_by', 'checks.result', 'checks.who', 'places'],
    ...['readings.value', 'readings.who', 'crew.hours', 'crew.remark', 'crew.who'],
  ],
  sheet: ['jobs.outcome', 'scan'],
  person: ['photo', 'created_by', 'employer'],
  doc: ['title', 'holder', 'proofs'],
}
const ROLES = ['r0', 'r1', 'r2', 'r3', 'r4']
const SCOPES = ['own', 'own', 'assigned', 'assigned', 'all']

function withRandomRoles(next: Random): CompiledAccess {
  const some = (all: readonly string[]): string[] => all.filter(() => next() < 0.15)
  const definition: JsonObject = change(
    DEFINITION,
    ...ROLES.map((id, n) => ({
      at: ['roles', id],
      set: role({
        party_scope: SCOPES[n],
        records: Object.fromEntries(
          TYPES.filter((type) => type === 'job' || next() < 0.85).map((type) => [type, ['read']]),
        ),
        hidden_fields: Object.fromEntries(
          Object.entries(HIDEABLE).map(([type, paths]) => [type, some(paths)]),
        ),
      }),
    })),
  )
  return compileAccess(definition)
}
/** One role of each scope, and two together: a part may then be closed on some rows alone. */
const ROLE_SETS = [['r0'], ['r2'], ['r4'], ['r0', 'r2'], ['r1', 'r3'], ['r1', 'r4']]

type Kind = 'value' | 'link' | 'place' | 'past a link' | 'part of a group' | 'table'
interface Asked {
  readonly path: string
  readonly kind: Kind
}

/** Every field of the type, every part of its groups, and what stands behind its links, two links far. */
function pathsOf({ types }: CompiledAccess, type: string, depth = 0): readonly Asked[] {
  return [...(types.get(type)?.fields ?? [])].flatMap(([name, field]): readonly Asked[] => {
    // the id is beside the values and not in them; what is worked out from other records is empty here
    if (name === 'id' || field.engineWritten) return []
    if (field.kind === 'group')
      return ['k1', 'k2'].flatMap((item) =>
        [...field.inner.keys()]
          .filter((part) => ['result', 'reason', 'who'].includes(part))
          .map((part) => ({ path: `${item}.${part}`, kind: 'part of a group' as const })),
      )
    if (field.kind !== 'link' || field.to === undefined)
      return [{ path: name, kind: field.kind === 'table' ? 'table' : 'value' }]
    const heads = field.slots ? [name, `${name}[0]`, `${name}[1]`] : [name]
    const past = depth === 2 ? [] : pathsOf({ types } as CompiledAccess, field.to, depth + 1)
    return heads.flatMap((head) => [
      { path: head, kind: head === name ? ('link' as const) : ('place' as const) },
      ...past.map(({ path }) => ({ path: `${head}.${path}`, kind: 'past a link' as const })),
    ])
  })
}

type Values = Readonly<Record<string, unknown>>
interface Cell {
  readonly items: readonly {
    readonly id: string
    readonly slot?: number
    readonly through?: Values
    readonly values?: Values
  }[]
  readonly hasHidden: boolean
  readonly hiddenSlots?: readonly number[]
}
const isCell = (value: unknown): value is Cell =>
  typeof value === 'object' && value !== null && 'items' in value

/** What an answer has at a path; `hides`: it says that there is more than it tells. Undefined: nothing is said of it. */
interface Found {
  readonly value: unknown
  readonly hides: boolean
  /** The link the path begins with is told of whole: what is closed is further in. */
  readonly isLinkTold: boolean
}
function foundAt(values: Values, [segment = '', ...rest]: readonly string[]): Found {
  const [, name = '', index] = /^(\w+)(?:\[(\d)\])?$/u.exec(segment) ?? []
  if (/^k\d$/u.test(name)) {
    const item = (values['checks'] as Values | undefined)?.[name] as Values | undefined
    return { value: item?.[rest[0] ?? ''], hides: false, isLinkTold: true }
  }
  const value = values[name]
  if (!isCell(value)) return { value, hides: false, isLinkTold: true }
  const slot = index === undefined ? null : Number(index)
  const isLinkTold =
    slot === null || value.hiddenSlots === undefined
      ? !value.hasHidden
      : !value.hiddenSlots.includes(slot)
  const items = value.items
    .filter((one) => slot === null || one.slot === slot)
    .map(({ id, through, values: inner = {} }) => ({
      // what is written on the link itself counts for what is past it as well
      ...{ id, through },
      past: rest.length === 0 ? null : foundAt(inner, rest),
    }))
  const hides = !isLinkTold || items.some(({ past }) => past?.hides === true)
  return { value: items, hides, isLinkTold }
}

/** As JSON leaves it: what is not there and what is undefined are the same. */
const isSame = (a: unknown, b: unknown): boolean =>
  a !== undefined && isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)))
/** Something to try out: no key gives away that there is nothing. */
const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || (Array.isArray(value) && value.length === 0)

it('the key of a cell is given for what the person sees whole on that record, and for nothing else', async () => {
  const totals = new Map<string, number>()
  const count = (what: string): unknown => totals.set(what, (totals.get(what) ?? 0) + 1)
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const next = random(seed * 7_919)
    const { world, us, records, people } = await filled(next)
    const compiled = withRandomRoles(next)
    const readerOf = (access: Access): Parameters<typeof seenPaths>[1] => ({
      ...{ access, models: MODELS, userId: people[0]?.id ?? '', at: world },
    })
    const owner = effectiveAccess(
      compiled,
      person([], { accountOwner: true, isMember: false, partyId: null, people: 'owner' }),
    )
    for (const type of TYPES) {
      const asked = pathsOf(compiled, type)
      const paths = asked.map(({ path }) => path)
      const ids = records.filter((r) => r.type === type).map(({ id }) => id)
      const read = async (access: Access): Promise<ReadonlyMap<string, Values>> => {
        const grant = access.record(type, 'read')
        if (grant === null) return new Map()
        const rows = await db.inScope(world, (tx) =>
          readRecords(tx, readerOf(access), grant, ids, paths),
        )
        return new Map(rows.map(({ id, values }) => [id, values]))
      }
      const all = await read(owner)
      for (const roles of ROLE_SETS) {
        const access = effectiveAccess(compiled, person(roles, { partyId: us }))
        const grant = access.record(type, 'read')
        if (grant === null) continue
        const mine = await read(access)
        const seen = await db.inScope(world, (tx) =>
          seenPaths(tx, readerOf(access), grant, { ids, paths }),
        )
        expect([...seen.records.keys()]).toEqual([...mine.keys()])
        for (const [id, values] of mine)
          for (const [n, { path, kind }] of asked.entries()) {
            const [told, whole] = [values, all.get(id) ?? {}].map((v) =>
              foundAt(v, path.split('.')),
            )
            const isOpen =
              seen.paths[n] !== null && told?.hides === false && isSame(told.value, whole?.value)
            expect(
              seen.records.get(id)?.[n],
              `${String(seed)} ${roles.join('+')} ${type} ${path} ${id}`,
            ).toBe(isOpen)
            // a path that is closed on every record never comes to the question
            if (seen.paths[n] === null || isEmpty(whole?.value)) continue
            const why = isOpen
              ? 'open'
              : told?.isLinkTold === true
                ? 'closed'
                : 'not told of the link'
            count(`${kind}: ${why}`)
          }
      }
    }
  }
  // each way to an answer was taken, and not by luck alone
  const kinds: readonly Kind[] = ['value', 'link', 'past a link', 'part of a group', 'table']
  const ways = [
    ...kinds.flatMap((kind) => [`${kind}: open`, `${kind}: closed`]),
    ...['link', 'place', 'past a link'].map((kind) => `${kind}: not told of the link`),
    'place: open',
  ]
  for (const way of ways) expect(totals.get(way) ?? 0, way).toBeGreaterThan(20)
})

it('a filter of a file finds nobody whom the file does not name, whatever another role reads', async () => {
  const totals = { found: 0, kept: 0 }
  const compiled = compileAccess(DEFINITION)
  for (let seed = 1; seed <= 3; seed += 1) {
    const { world, us, records, people } = await filled(random(seed * 4_241))
    // exports what is of their own company, and reads every record with the name of everybody
    const access = effectiveAccess(compiled, person(['near', 'all_gives'], { partyId: us }))
    const reader = { access, models: MODELS, userId: people[0]?.id ?? '', at: world }
    const [give, read] = [access.record('job', 'export'), access.record('job', 'read')]
    if (give === null || read === null) throw new Error('no grant')
    const ids = records.filter(({ type }) => type === 'job').map(({ id }) => id)
    const columns = ['uploader', 'created_by']
    const file = await db.inScope(world, (tx) => exportRows(tx, reader, give, { ids, columns }))
    if (!file.ok) throw new Error(file.code)
    const wide = await db.inScope(world, (tx) => readRecords(tx, reader, read, ids, columns))
    const inFile = new Set(file.rows.map(({ row }) => row.id))
    const naming = (
      rows: readonly { readonly id: string; readonly values: Values }[],
      [field, who]: readonly [string, string],
    ): string[] =>
      rows
        .filter(({ values }) => (values[field] as { id?: string } | null)?.id === who)
        .map(({ id }) => id)
        .toSorted()
    for (const field of columns)
      for (const { id: who } of people) {
        const request = { columns: [], sort: [], filter: { field, is: who } }
        const found = await db.inScope(world, (tx) => listIds(tx, reader, give, request, 100))
        if (!found.ok) throw new Error(found.code)
        const named = naming(
          file.rows.map(({ row }) => row),
          [field, who],
        )
        expect(found.ids.toSorted(), `${String(seed)} ${field}`).toEqual(named)
        totals.found += named.length
        const known = naming(wide, [field, who]).filter((id) => inFile.has(id))
        totals.kept += known.length - named.length
      }
    // the row does not say for which company it was changed last, so that nobody of one company may ask
    const changed = { columns: [], sort: [], filter: { field: 'updated_by', is: randomUUID() } }
    const refused = await db.inScope(world, (tx) => listIds(tx, reader, give, changed, 100))
    expect(refused).toMatchObject({ ok: false, code: 'not_filterable' })
  }
  expect(totals.found).toBeGreaterThan(5)
  expect(totals.kept).toBeGreaterThan(5)
})
