// The rows of one table (decision 0021 §3, `view`): what the table always filters by holds for them whatever else is
// asked, for the page as for the number, and a table that is not the person's, or not of these records, is not there.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  compileAccess,
  compileRecords,
  countRecords,
  effectiveAccess,
  exportRows,
  listIds,
  listRecords,
  viewDefinition,
} from '../../src/index.ts'
import type { ListRefused, ListRequest } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { LIST_DEFINITION, rowsOfPage } from './list-world.ts'
import { addChanges } from './read-world.ts'
import { record, openTestDatabase } from './world.ts'
import type { TestDatabase, World } from './world.ts'

const label = { tr: 'x', en: 'x' }
const table = (where?: object, type = 'thing'): object => ({
  ...{ type: 'grid', module: 'jobs', record_type: type, label, columns: [], edit: 'none' },
  ...(where === undefined ? {} : { where }),
})
const VIEWS = {
  every_thing: table(),
  heavy: table({ field: 'weight', gte: 'settings.heavy_from' }),
  late: table({ all: [{ field: 'day', lt: 'today' }, { not: { field: 'weight', is: null } }] }),
  // a setting that is a list stands for each of its values
  named: table({ field: 'mark', in: 'settings.names' }),
  not_named: table({ not: { field: 'mark', in: 'settings.names' } }),
  named_in_none: table({ field: 'mark', in: 'settings.no_names' }),
  not_in_none: table({ not: { field: 'mark', in: 'settings.no_names' } }),
  with_ready: {
    ...table({ field: 'day', is_not: null }),
    saved_filters: [
      { id: 'light', label, where: { field: 'weight', lt: 10 } },
      { id: 'past', label, where: { field: 'day', lt: 'today' } },
      { id: 'secret_ones', label, where: { field: 'secret', is_not: null } },
      { id: 'counted_ones', label, where: { field: 'counted', gt: 1 } },
      { id: 'of_itself', label, where: { field: 'weight', is: 'this.weight' } },
      { label, where: { field: 'weight', gte: 10 } },
    ],
  },
  after_a_number: table({ field: 'moment', gt: 'settings.heavy_from' }),
  as_heavy_as_a_name: table({ field: 'weight', in: 'settings.names' }),
  of_itself: table({ field: 'weight', is: 'this.weight' }),
  on_today: table({ field: 'day', is: 'today' }),
  within_today: table({ field: 'moment', is: 'today' }),
  since_today: table({ field: 'moment', gte: 'today' }),
  secrets: table({ field: 'secret', is: null }),
  boxes: table(undefined, 'box'),
}
const DEFINITION = change(
  LIST_DEFINITION,
  ...Object.entries(VIEWS).map(([id, set]) => ({ at: ['views', id], set })),
  { at: ['views', 'unlisted'], set: table() },
  { at: ['modules', 'jobs', 'label'], set: label },
  { at: ['modules', 'jobs', 'menu'], set: Object.keys(VIEWS) },
  { at: ['project', 'settings', 'heavy_from'], set: { label, type: 'number', value: 10 } },
  {
    at: ['project', 'settings', 'names'],
    set: { label, type: 'text_list', value: ['bir', 'iki'] },
  },
  { at: ['project', 'settings', 'no_names'], set: { label, type: 'text_list', value: [] } },
  {
    at: ['roles', 'blind'],
    set: role({ records: { thing: ['read'] }, hidden_fields: { thing: ['secret'] } }),
  },
  { at: ['roles', 'reads_things'], set: role({ records: { thing: ['read'] } }) },
  {
    at: ['roles', 'blind_export'],
    set: role({ records: { thing: ['read', 'export'] }, hidden_fields: { thing: ['secret'] } }),
  },
)
const compiled = compileAccess(DEFINITION)
const models = compileRecords(DEFINITION)

let db: TestDatabase
let world: World
const me = randomUUID()
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const day = (shift: number): string =>
  new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10)
const thing = (key: string, data: object): ReturnType<typeof record> =>
  record('thing', { key, data: { ...data } })

beforeEach(async () => {
  world = await db.project([])
  await db.add(world, [
    thing('HAFİF', { mark: 'bir', weight: 5, day: day(-3), moment: `${day(-3)}T10:00:00.000Z` }),
    thing('AĞIR', { mark: 'üç', weight: 20, day: day(3), moment: `${day(3)}T10:00:00.000Z` }),
    thing('BOŞ', { day: day(-3), secret: 'x' }),
  ])
})

type Asked = Partial<ListRequest> & { readonly type?: string }
/** The keys of the page and the number, or the refusal both gave. */
async function asked(
  { type = 'thing', ...request }: Asked,
  roles: readonly string[] = ['every'],
): Promise<readonly (string | null)[] | string> {
  const access = effectiveAccess(compiled, person(roles))
  const read = access.record(type, 'read')
  if (read === null) throw new Error('no grant')
  const reader = { access, models, userId: me, at: world }
  const whole = { columns: [], sort: [], offset: 0, limit: 200, ...request }
  const [page, counted] = await db.inScope(world, async (tx) => [
    await listRecords(tx, reader, { read }, whole),
    await countRecords(tx, reader, { read }, request),
  ])
  if (!page.ok || !counted.ok) {
    expect(counted).toEqual(page)
    return (page as ListRefused).code
  }
  const keys = rowsOfPage(page).map(({ key }) => key)
  expect(counted.count).toBe(keys.length)
  return keys
}

describe('the rows of a table', () => {
  it.each<[string, readonly string[]]>([
    ['every_thing', ['AĞIR', 'BOŞ', 'HAFİF']],
    // a setting of the project stands for its value
    ['heavy', ['AĞIR']],
    ['late', ['HAFİF']],
    ['since_today', ['AĞIR']],
    ['named', ['HAFİF']],
    ['not_named', ['AĞIR', 'BOŞ']],
    // nothing in the list is none of them, not those without a value: as in evaluate
    ['named_in_none', []],
    ['not_in_none', ['AĞIR', 'BOŞ', 'HAFİF']],
    // of another type: equal to nothing, and no error of the database
    ['after_a_number', []],
    ['as_heavy_as_a_name', []],
  ])('%s: %j', async (view, keys) => {
    const found = await asked({ view })
    expect(typeof found === 'string' ? found : found.toSorted()).toEqual(keys)
  })

  it('are those of the table whatever filter comes with it', async () => {
    expect(await asked({ view: 'heavy', filter: { field: 'weight', lt: 10 } })).toEqual([])
    expect(await asked({ view: 'heavy', filter: { field: 'weight', gt: 1 } })).toEqual(['AĞIR'])
    const either = {
      any: [
        { field: 'weight', is: 5 },
        { field: 'weight', is: 20 },
      ],
    }
    expect(await asked({ view: 'heavy', filter: either, search: 'a' })).toEqual(['AĞIR'])
  })

  it.each<[string, Asked, readonly string[]]>([
    ['there is none', { view: 'nowhere' }, ['every']],
    ['every object has it', { view: 'constructor' }, ['every']],
    ['it is in no menu', { view: 'unlisted' }, ['every']],
    ['it is of other records', { view: 'boxes' }, ['every']],
    ['its filter cannot be asked of a list', { view: 'of_itself' }, ['every']],
    ['it filters by what is hidden', { view: 'secrets' }, ['blind']],
  ])('is not_found where %s', async (_why, request, roles) => {
    expect(await asked(request, roles)).toBe('not_found')
  })
})

describe('a ready filter of the table', () => {
  const ready = (saved: string, more: Asked = {}, roles?: readonly string[]): Promise<unknown> =>
    asked({ view: 'with_ready', saved, ...more }, roles)

  it('holds together with the filter of the table and that of the person', async () => {
    expect(await ready('light')).toEqual(['HAFİF'])
    expect(await ready('past')).toEqual(['BOŞ', 'HAFİF'])
    expect(await ready('past', { filter: { field: 'weight', is: null } })).toEqual(['BOŞ'])
    expect(await ready('past', { search: 'haf' })).toEqual(['HAFİF'])
    expect(await ready('secret_ones')).toEqual(['BOŞ'])
  })

  it('without an id is asked for by the one the definition of the table gives', async () => {
    const access = effectiveAccess(compiled, person(['every']))
    const id = viewDefinition(access, 'with_ready')?.view.saved.at(-1)?.id ?? ''
    expect(id).toMatch(/^f_[0-9a-f]{12}$/u)
    expect(await ready(id)).toEqual(['AĞIR'])
  })

  it.each<[string, string, Asked, readonly string[]]>([
    ['there is none', 'nowhere', {}, ['every']],
    ['it is called by its place', '0', {}, ['every']],
    ['it asks for what is closed to the person', 'secret_ones', {}, ['blind']],
    ['it waits for what is not worked out yet', 'counted_ones', {}, ['every']],
    ['no list can be asked by it', 'of_itself', {}, ['every']],
    ['it is of another table', 'light', { view: 'every_thing' }, ['every']],
    ['no table is named', 'light', { view: undefined }, ['every']],
  ])('is unknown_filter where %s', async (_why, saved, more, roles) => {
    expect(await ready(saved, more, roles)).toBe('unknown_filter')
  })
})

it('today is a day in the project: without its zone the table is refused, others are not', async () => {
  await db.owner.query(`update project set timezone = 'Nowhere/Town' where id = $1`, [
    world.projectId,
  ])
  expect(await asked({ view: 'late' })).toBe('time_zone_unknown')
  expect(await asked({ view: 'heavy' })).toEqual(['AĞIR'])
})

// Twenty-six hours apart: at every moment it is another day in one of them than in the other, and than in UTC in one.
it.each([
  ['Pacific/Kiritimati', '+14:00'],
  ['Etc/GMT+12', '-12:00'],
])('today is the day it is in the project: %s', async (timeZone, offset) => {
  await db.owner.query('update project set timezone = $2 where id = $1', [
    world.projectId,
    timeZone,
  ])
  const today = new Date().toLocaleDateString('sv-SE', { timeZone })
  const begins = Date.parse(`${today}T00:00:00.000${offset}`)
  const next = begins + 86_400_000
  const at = (ms: number): object => ({
    // the day of the wall there, and the moment itself
    day: new Date(ms).toLocaleDateString('sv-SE', { timeZone }),
    moment: new Date(ms).toISOString(),
  })
  await db.add(world, [
    thing('DÜN', at(begins - 1)),
    thing('BUGÜN BAŞI', at(begins)),
    thing('BUGÜN SONU', at(next - 1)),
    thing('YARIN', at(next)),
  ])
  for (const view of ['on_today', 'within_today'])
    expect(await asked({ view })).toEqual(['BUGÜN BAŞI', 'BUGÜN SONU'])
})

it('only the views with a filter have a condition, and it is not changed by anybody', () => {
  expect([...models.views.keys()].filter((id) => Object.hasOwn(VIEWS, id)).toSorted()).toEqual([
    ...['after_a_number', 'as_heavy_as_a_name', 'heavy', 'late', 'named', 'named_in_none'],
    ...['not_in_none', 'not_named', 'of_itself', 'on_today', 'secrets', 'since_today'],
    ...['with_ready', 'within_today'],
  ])
  expect(Object.isFrozen(models.views.get('heavy'))).toBe(true)
})

describe('the rows of a file', () => {
  const columns = ['weight']
  /** One role reads everything, another exports all but the secret. */
  const both = effectiveAccess(compiled, person(['reads_things', 'blind_export']))
  const ids = async (asked: object, max = 100): Promise<unknown> => {
    const grant = both.record('thing', 'export')
    if (grant === null) throw new Error('no grant')
    const reader = { access: both, models, userId: me, at: world }
    const request = { columns, sort: [], ...asked }
    const found = await db.inScope(world, (tx) => listIds(tx, reader, grant, request, max))
    return found.ok ? found.ids.length : found
  }

  it('are chosen by nothing that is not exported, whatever another role reads', async () => {
    const closed = { ok: false, code: 'unknown_field' }
    const read = both.record('thing', 'read')
    const all = await ids({})
    expect(all).toBeGreaterThan(1)
    for (const asked of [
      { view: 'secrets' },
      { filter: { field: 'secret', is: null } },
      { sort: [{ field: 'secret' }] },
      { columns: ['secret'] },
    ]) {
      expect(await ids(asked), JSON.stringify(asked)).toEqual(closed)
      if (read === null) throw new Error('no grant')
      const reader = { access: both, models, userId: me, at: world }
      const request = { columns, sort: [], offset: 0, limit: 100, ...asked }
      const page = await db.inScope(world, (tx) => listRecords(tx, reader, { read }, request))
      expect(page.ok, JSON.stringify(asked)).toBe(true)
    }
    expect(await ids({ view: 'with_ready', saved: 'secret_ones' })).toEqual({
      ...{ ok: false, code: 'unknown_filter' },
    })
  })

  it('are said to be too many, with their number, and none is given', async () => {
    const all = await ids({})
    expect(await ids({}, all as number)).toBe(all)
    expect(await ids({}, 1)).toEqual({ ok: false, code: 'too_many', count: all })
  })

  it('have each the number of its own last change, and none where nothing was changed', async () => {
    const grant = both.record('thing', 'export')
    if (grant === null) throw new Error('no grant')
    const [first, second, never] = [1, 2, 3].map((weight) =>
      thing(`SEQ ${String(weight)}`, { weight }),
    )
    if (first === undefined || second === undefined || never === undefined) throw new Error('three')
    await db.add(world, [first, second, never])
    const by = world.userId
    await addChanges(
      db.owner,
      world,
      [first, second, first, second, second].map((one) => ({ record: one, by, party: null })),
    )
    // `new_value` has the turn of the change, as the test wrote it
    const { rows } = await db.owner.query<{ seq: string; turn: number }>(
      `select seq::text, new_value::int as turn from record_change where project_id = $1`,
      [world.projectId],
    )
    const seqOf = (turn: number): bigint => BigInt(rows.find((r) => r.turn === turn)?.seq ?? -1)
    const reader = { access: both, models, userId: me, at: world }
    const asked = { ids: [second.id, never.id, randomUUID(), first.id], columns }
    const read = await db.inScope(world, (tx) => exportRows(tx, reader, grant, asked))
    if (!read.ok) throw new Error(read.code)
    expect(read.rows.map(({ row, seq }) => [row.id, row.values['weight'], seq])).toEqual([
      [second.id, 2, seqOf(5)],
      [never.id, 3, 0n],
      [first.id, 1, seqOf(3)],
    ])
  })

  it('come in the order of the list, those without a value last and the equal ones by their id', async () => {
    // written in another order than that of their numbers: 7 and 40 share no divisor
    const more = Array.from({ length: 40 }, (_v, n) =>
      thing(`N${String(10 + ((n * 7) % 40))}`, n % 4 === 0 ? {} : { weight: n % 3 }),
    )
    const at = await db.project([])
    await db.add(at, more)
    const [grant, read] = [both.record('thing', 'export'), both.record('thing', 'read')]
    if (grant === null || read === null) throw new Error('no grant')
    const reader = { access: both, models, userId: me, at }
    const weightOf = ({ data }: (typeof more)[number]): number | null =>
      (data['weight'] as number | undefined) ?? null
    const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1)
    const byWeight =
      (turn: 1 | -1) =>
      (a: (typeof more)[number], b: (typeof more)[number]): number => {
        const [x, y] = [weightOf(a), weightOf(b)]
        if (x === y) return byId(a, b)
        return x === null ? 1 : y === null ? -1 : turn * (x - y)
      }
    const orders = [
      { sort: [], wanted: more.toSorted((a, b) => (a.key < b.key ? -1 : 1)) },
      { sort: [{ field: 'weight' }], wanted: more.toSorted(byWeight(1)) },
      { sort: [{ field: 'weight', desc: true }], wanted: more.toSorted(byWeight(-1)) },
    ]
    for (const { sort, wanted } of orders) {
      const request = { columns, sort }
      const found = await db.inScope(at, (tx) => listIds(tx, reader, grant, request, 100))
      expect(found, JSON.stringify(sort)).toEqual({ ok: true, ids: wanted.map(({ id }) => id) })
      const page = await db.inScope(at, (tx) =>
        listRecords(tx, reader, { read }, { ...request, offset: 0, limit: 100 }),
      )
      expect(rowsOfPage(page).map(({ id }) => id)).toEqual(wanted.map(({ id }) => id))
    }
  })
})
