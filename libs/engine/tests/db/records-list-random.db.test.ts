// The filter of a list in SQL against `evaluate` in memory (decision 0019, "Testler"): random records, with values left
// from other definitions among them, and random filters give the same records, the same number of them and, sorted, the
// same order. What the person may know is worked out in list-world.ts, without the code under test.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  clockAt,
  compileAccess,
  compileRecords,
  evaluate,
  fieldAtPath,
  readFilter,
} from '../../src/index.ts'
import type { Condition, FilterField } from '../../src/index.ts'
import type { JsonValue } from '@qualitek/definition'
import {
  count,
  list,
  LIST_DEFINITION,
  LIST_MODELS,
  listAccess,
  rowsOfPage,
  valuesIn,
} from './list-world.ts'
import type { Known, Lister, Me } from './list-world.ts'
import { change } from '../support.ts'
import { random } from './random-world.ts'
import type { Random } from './random-world.ts'
import { addPeople, nameParty, setPeople } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestLink, TestRecord, World } from './world.ts'

const WORLDS = 3
const RECORDS = 80
const FILTERS = 130
/** The clocks go forward there on this night, and its days begin at 21:00 or 22:00 of the day before in UTC. */
const ZONES = ['Europe/Istanbul', 'Europe/Berlin', 'America/St_Johns']

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const picker =
  (next: Random) =>
  <T>(all: readonly T[]): T =>
    all[Math.floor(next() * all.length)] as T

const DAYS = ['2026-03-28', '2026-03-29', '2026-03-30', '2026-10-25', '1900-01-01', '2200-12-31']
const MOMENTS = [
  ...['2026-03-28T20:59:59.999Z', '2026-03-28T21:00:00.000Z', '2026-03-28T23:00:00.000Z'],
  ...['2026-03-29T01:00:00.000Z', '2026-03-29T21:59:59.999Z', '2026-03-29T22:00:00.000Z'],
  ...['2026-10-24T22:00:00.000Z', '2026-10-25T23:30:00.000Z'],
]
/** What nobody writes into these fields today. */
const STRANGE: readonly JsonValue[] = [
  ...['', 'x', '12', '2026-02-30', '2026-3-1', 'today', 'infinity', '1899-12-31', '2201-01-01'],
  ...['2026-03-29T01:00:00Z', '2026-02-30T01:00:00.000Z', '2026-03-29T24:00:00.000Z'],
  // as long as a day, or with its marks in their places
  ...[
    '2026-03-2x',
    '2026/03/28',
    '20-6-03-28',
    '----------',
    '202६-03-28',
    ' 2026-3-28',
    '2026-13-01',
  ],
  ...['2026-03-28\n', '\n2026-03-28', '2026-03-28 BC', '2026-00-10', '2026-03-00', '0026-03-28'],
  ...[['2026-03-28'], { day: '2026-03-28' }],
  ...[0, 5, true, null, ['red', 7], [], [5], { from: 1 }, { a: 1 }, 'RED', '٢٠٢٦-٠٣-٢٩'],
]

interface Pools {
  readonly parties: readonly string[]
  readonly people: readonly string[]
  readonly records: readonly string[]
}

const VALUES = {
  mark: ['PASO 1', 'paso', 'Çİ-1', 'ci–1', 'a_b', 'a%b', '100', 'I1', 'ı1'],
  remark: ['👷‍♂️ baktı', 'iki\nsatır', 'KÖK pası', 'dolgu', '%'],
  weight: [0, 0.1, 0.3, 5, 12.25, 99],
  any_number: [-3.5, 0, 1e14, 5],
  day: DAYS,
  moment: MOMENTS,
  sure: [true, false],
  colour: ['red', 'blue', 'old'],
  colours: [['red'], ['blue', 'red'], ['old', 'blue'], ['blue']],
  span: [{ from: 1, to: 2 }],
  thing_seq: ['T-001', 'T-002'],
  counted: [4, 9],
  loaded_day: DAYS,
  loaded_colour: ['red', 'blue', 'old'],
  loaded_weight: [0, 0.3, 5, 12.25],
  loaded_mark: ['PASO 1', 'paso', 'Çİ-1'],
  loaded_thing_seq: ['T-001', 'eski 7'],
} as const satisfies Readonly<Record<string, readonly JsonValue[]>>
const HEATS = ['H1', 'h2', 'bad']

function worldOf(next: Random, us: string, them: string, me: string): Known {
  const pick = picker(next)
  const people = [
    { id: me, name: 'Ben', party: us },
    { id: randomUUID(), name: 'Biz', party: us, active: false },
    { id: randomUUID(), name: 'Onlar', party: them },
    { id: randomUUID(), name: 'Hiç' },
  ]
  const who = people.map(({ id }) => id)
  const some = (values: readonly JsonValue[]): JsonValue | undefined => {
    const n = next()
    if (n < 0.25) return undefined
    return n < 0.4 ? pick(STRANGE) : pick(values)
  }
  const dataOf = (): Record<string, JsonValue | undefined> => ({
    ...Object.fromEntries(Object.entries(VALUES).map(([name, values]) => [name, some(values)])),
    ...{ maker: some([us, them]), by: some(who), picture: some([us]) },
    ends: some([
      {
        left: {
          heat: pick(HEATS),
          shade: pick(VALUES.colour),
          only_left: 1,
          loaded_day: pick(DAYS),
        },
      },
      { left: { heat: 7 }, right: { heat: pick(HEATS) } },
      { right: { shade: 'red', why: 'x' } },
    ]),
  })
  const things = Array.from({ length: RECORDS }, () =>
    record('thing', {
      party: pick([us, us, them, null]),
      created: pick([us, them, null]),
      data: JSON.parse(JSON.stringify(dataOf())) as TestRecord['data'],
      deleted: next() < 0.1,
    }),
  )
  const boxes = Array.from({ length: 5 }, (_v, n) =>
    record('box', { data: { box_no: `B${String(n)}` } }),
  )
  const to = (from: TestRecord, field: string, all: readonly TestRecord[]): TestLink =>
    link(from, field, pick(all), { deleted: next() < 0.15, position: Math.floor(next() * 5) })
  const links = things.flatMap((thing) => [
    ...(next() < 0.7 ? [to(thing, 'twin', things)] : []),
    ...(next() < 0.7 ? [to(thing, 'box', boxes)] : []),
    ...Array.from({ length: Math.floor(next() * 4) }, () => to(thing, 'others', things)),
  ])
  const records = [...things, ...boxes]
  const hands = records.map(({ id }) => ({ record: id, created: pick(who), updated: pick(who) }))
  return { records, links, people, hands, openedAt: '2026-03-29T01:00:00.123Z' }
}

const PATHS = [
  ...Object.keys(VALUES),
  ...[
    'maker',
    'by',
    'picture',
    'left.heat',
    'right.heat',
    'left.shade',
    'left.only_left',
    'left.loaded_day',
  ],
  ...['created_by', 'updated_by', 'created_at', 'twin', 'box', 'others', 'twin.weight', 'twin.day'],
  ...['twin.colours', 'others.mark', 'others.weight', 'others.moment', 'twin.others.colour'],
  ...['box.box_no', 'twin.box.box_no', 'twin.created_by', 'others.by', 'twin.left.heat'],
]
const OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains'] as const

/** A filter as a page would send it; some of them are refused. */
function filterOf(next: Random, pools: Pools, depth = 1): object {
  const pick = picker(next)
  if (depth < 4 && next() < 0.45) {
    const inner = (): object => filterOf(next, pools, depth + 1)
    const op = pick(['all', 'any', 'not'] as const)
    return op === 'not'
      ? { not: inner() }
      : { [op]: Array.from({ length: 1 + Math.floor(next() * 3) }, inner) }
  }
  const field = pick(PATHS)
  const last = field.split('.').at(-1) ?? ''
  const valueOf = (): unknown => {
    if (next() < 0.1) return null
    if (['by', 'created_by', 'updated_by'].includes(last)) return pick(pools.people)
    if (['twin', 'box', 'others'].includes(last)) return { id: pick(pools.records) }
    if (last === 'maker') return pick(pools.parties)
    if (last === 'colours' || last === 'shade') return pick(VALUES.colour)
    if (last === 'heat') return pick(['H1', 'h', 'b', 'bad'])
    if (last === 'box_no') return pick(['B1', 'b', '2'])
    if (last === 'created_at') return pick([...MOMENTS, ...DAYS, '2026-03-29T01:00:00.123Z'])
    if (last === 'moment') return pick([...MOMENTS, ...DAYS])
    if (last === 'mark') return pick(['PASO', 'ÇI-1', 'CI-1', '_', '%', '1', 'paso'])
    if (last === 'remark') return pick(['👷♂', 'kök', '%', 'SATIR', 'dolgu', '\u200d'])
    if (last.startsWith('loaded_'))
      return pick((VALUES as Readonly<Record<string, readonly unknown[]>>)[last.slice(7)] ?? [1])
    return pick((VALUES as Readonly<Record<string, readonly unknown[]>>)[last] ?? [1])
  }
  const op = pick(OPS)
  return {
    field,
    [op]: op === 'in' ? Array.from({ length: 1 + Math.floor(next() * 3) }, valueOf) : valueOf(),
  }
}

const PEOPLE = [
  ['whoever sees every record', ['all_things'], null],
  ['somebody of one company', ['near_things'], 'us'],
] as const

describe('a filter gives the records evaluate says', () => {
  it.each(PEOPLE)('%s', async (_name, roles, scope) => {
    const totals = { asked: 0, refused: 0, some: 0, sorted: 0 }
    const opsUsed = new Set<string>()
    for (let seed = 1; seed <= WORLDS; seed += 1) {
      const next = random(seed * 7_919)
      const [us, them, me] = [randomUUID(), randomUUID(), randomUUID()]
      const world: World = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
      await nameParty(db.owner, us, 'us_co', 'B Firması')
      await nameParty(db.owner, them, 'them_co', 'A Firması')
      const timeZone = ZONES[seed % ZONES.length] ?? 'UTC'
      await db.owner.query('update project set timezone = $2 where id = $1', [
        world.projectId,
        timeZone,
      ])
      const known = worldOf(next, us, them, me)
      await addPeople(db.owner, world, known.people)
      await db.add(world, known.records, known.links)
      await setPeople(db.owner, known.hands)
      await db.owner.query('update record set created_at = $2 where project_id = $1', [
        world.projectId,
        // finer than what is shown
        '2026-03-29T01:00:00.123456Z',
      ])
      const who: Lister = { access: listAccess(roles, { partyId: us }), userId: me }
      const asks: Me = { id: me, us: scope === null ? null : us }
      const { sees, read } = valuesIn(known, asks)
      const things = known.records.filter((r) => r.type === 'thing' && sees(r))
      const clock = clockAt(new Date(), timeZone)
      const fieldOf = (path: string): FilterField | null => {
        const found = fieldAtPath(LIST_MODELS, 'thing', path)
        const closed = scope !== null && path.endsWith('updated_by')
        // of a type with nothing of theirs no field is known to a company, only that there is a link to it
        if (scope !== null && path.includes('box.')) return null
        return found && { ...found, linked: found.linked || found.field.type === 'link', closed }
      }
      const pools = {
        parties: [us, them, randomUUID()],
        people: [...known.people.map(({ id }) => id), randomUUID()],
        records: known.records.map(({ id }) => id),
      }
      const expectedOf = (filter: Condition): string[] =>
        things
          .filter((r) => evaluate(filter, { read: read(r), clock }) === true)
          .map(({ id }) => id)
          .sort()
      await db.inScope(world, async (tx) => {
        for (let n = 0; n < FILTERS; n += 1) {
          const filter = filterOf(next, pools)
          const asked = readFilter(filter, fieldOf, timeZone)
          const page = await list(tx, world, who, { filter })
          const counted = await count(tx, world, who, { filter })
          const text = `${String(seed)} ${JSON.stringify(filter)}`
          if (!asked.ok) {
            expect(page, text).toEqual(asked)
            expect(counted, text).toEqual(asked)
            totals.refused += 1
            continue
          }
          const expected = expectedOf(asked.filter)
          expect(
            rowsOfPage(page)
              .map(({ id }) => id)
              .sort(),
            text,
          ).toEqual(expected)
          expect(counted, text).toEqual({ ok: true, count: expected.length })
          totals.asked += 1
          if (expected.length > 0 && expected.length < things.length) totals.some += 1
          for (const op of OPS) if (text.includes(`"${op}":`)) opsUsed.add(op)
        }
      })
    }
    expect(opsUsed.size).toBe(OPS.length)
    expect(totals.asked).toBeGreaterThan(120)
    expect(totals.some).toBeGreaterThan(60)
    expect(totals.refused).toBeGreaterThan(50)
  })
})

const SETTINGS: Readonly<Record<string, JsonValue>> = {
  marks: ['paso', '100', 'a_b'],
  colours: ['red', 'old'],
  times: ['2026-03-28T21:00:00.000Z', '2026-03-29'],
  nothing: [],
  mark: 'PASO',
  day: '2026-03-29',
  limit: 5,
  sure: true,
}
/** What a setting stands for, written out: a list with nothing in it has nobody in it (decision 0021, 6-1c-2). */
const writtenOut = (name: string): JsonValue => SETTINGS[name] ?? null

/** A filter with settings in the place of some values, and the same one with their values written out. */
function withSettings(next: Random, filter: object): readonly [object, object] {
  const pick = picker(next)
  const [[op, inner] = ['', null]] = Object.entries(filter).filter(([name]) => name !== 'field')
  if (op === 'not') {
    const [a, b] = withSettings(next, inner as object)
    return [{ not: a }, { not: b }]
  }
  if (op === 'all' || op === 'any') {
    const parts = (inner as readonly object[]).map((one) => withSettings(next, one))
    return [{ [op]: parts.map(([a]) => a) }, { [op]: parts.map(([, b]) => b) }]
  }
  if (next() < 0.3) return [filter, filter]
  const names = Object.keys(SETTINGS).filter((n) => Array.isArray(SETTINGS[n]) === (op === 'in'))
  const name = pick(names)
  return [
    { ...filter, [op]: `settings.${name}` },
    { ...filter, [op]: writtenOut(name) },
  ]
}

const label = { tr: 'x', en: 'x' }
const VIEWS = 120

/** Tables with a random filter of their own: `s…` with settings, `w…` the same one written out. */
function tablesOf(
  next: Random,
  pools: Pools,
  timeZone: string,
): { readonly definition: typeof LIST_DEFINITION; readonly wheres: readonly object[] } {
  const open = (path: string): FilterField | null => {
    const found = fieldAtPath(LIST_MODELS, 'thing', path)
    return found && { ...found, linked: true }
  }
  const pairs = Array.from({ length: VIEWS * 4 }, () => filterOf(next, pools))
    // the validator refuses what a person is refused: the order of texts and the like
    .filter((filter) => readFilter(filter, open, timeZone).ok)
    .slice(0, VIEWS)
    .map((filter) => withSettings(next, filter))
  const view = (where: object): object => ({
    ...{ type: 'grid', module: 'jobs', record_type: 'thing', label, columns: [], edit: 'none' },
    where,
  })
  const ids = pairs.flatMap((_pair, n) => [`s${String(n)}`, `w${String(n)}`])
  return {
    wheres: pairs.map(([where]) => where),
    definition: change(
      LIST_DEFINITION,
      { at: ['modules', 'jobs', 'label'], set: label },
      { at: ['modules', 'jobs', 'menu'], set: ids },
      ...pairs.flatMap(([a, b], n) => [
        { at: ['views', `s${String(n)}`], set: view(a) },
        { at: ['views', `w${String(n)}`], set: view(b) },
      ]),
      ...Object.entries(SETTINGS).map(([name, value]) => ({
        at: ['project', 'settings', name],
        set: { label, type: 'text', value },
      })),
    ),
  }
}

it('the filter of a table gives the records evaluate says, a setting being its value', async () => {
  const totals = { asked: 0, hidden: 0, some: 0 }
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const next = random(seed * 104_729)
    const [us, them, me] = [randomUUID(), randomUUID(), randomUUID()]
    const world: World = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
    const timeZone = ZONES[seed % ZONES.length] ?? 'UTC'
    await db.owner.query('update project set timezone = $2 where id = $1', [
      world.projectId,
      timeZone,
    ])
    const known = worldOf(next, us, them, me)
    await addPeople(db.owner, world, known.people)
    await db.add(world, known.records, known.links)
    await setPeople(db.owner, known.hands)
    await db.owner.query('update record set created_at = $2 where project_id = $1', [
      world.projectId,
      '2026-03-29T01:00:00.123456Z',
    ])
    const pools = {
      parties: [us, them],
      people: known.people.map(({ id }) => id),
      records: known.records.map(({ id }) => id),
    }
    const { definition, wheres } = tablesOf(next, pools, timeZone)
    const compiled = compileAccess(definition)
    const models = compileRecords(definition)
    const access = listAccess(['all_things'], { partyId: us }, compiled)
    const who: Lister = { access, userId: me, models }
    const { sees, read } = valuesIn(known, { id: me, us: null })
    const things = known.records.filter((r) => r.type === 'thing' && sees(r))
    const clock = clockAt(new Date(), timeZone)
    await db.inScope(world, async (tx) => {
      for (const [n, where] of wheres.entries()) {
        const text = `${String(seed)} ${JSON.stringify(where)}`
        const written = models.views.get(`w${String(n)}`) as Condition
        const page = await list(tx, world, who, { view: `s${String(n)}` })
        const counted = await count(tx, world, who, { view: `s${String(n)}` })
        if (!page.ok) {
          // a word beside a moment is no moment: nobody is offered the table
          expect(page, text).toEqual({ ok: false, code: 'not_found' })
          expect(counted, text).toEqual(page)
          expect(JSON.stringify(written), text).toContain('"unknown"')
          totals.hidden += 1
          continue
        }
        const expected = things
          .filter((r) => evaluate(written, { read: read(r), clock }) === true)
          .map(({ id }) => id)
        const ids = page.rows.map(({ id }) => id)
        expect(ids.toSorted(), text).toEqual(expected.toSorted())
        expect(counted, text).toEqual({ ok: true, count: expected.length })
        totals.asked += 1
        if (expected.length > 0 && expected.length < things.length) totals.some += 1
      }
    })
  }
  expect(totals.asked).toBeGreaterThan(150)
  expect(totals.some).toBeGreaterThan(80)
  expect(totals.hidden).toBeGreaterThan(5)
})
