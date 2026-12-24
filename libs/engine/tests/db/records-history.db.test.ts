// The history of a record as a company is told of it that did not always have it (decision 0019 §7, §8): people and
// parties stand in it as names, and those of another company as somebody else, wherever they are named. Which changes
// are told is in operation-random.db.test.ts.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { compileAccess, compileRecords, effectiveAccess, readHistory } from '../../src/index.ts'
import type { HistoryPage, PastChange, RecordHistory } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { named, nameFor } from './definition.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
  at = await db.project()
  boss = await db.person(at, ['opener'])
})
afterAll(() => db.close())

async function did(rows: readonly RequestRow[], who = boss): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
async function historyFor(who: Writer, type: string, id: string): Promise<RecordHistory> {
  const told = await db.write(at, who, async (tx, writer) => {
    const grant = writer.access.record(type, 'read')
    return grant === null ? null : readHistory(tx, writer, grant, id, { limit: 50 })
  })
  if (told === null || told === 'unknown_page') throw new Error('no history')
  return told
}
const valuesAt = ({ operations }: RecordHistory, path: string): readonly unknown[] =>
  operations
    .flatMap(({ changes }) => changes)
    .filter((change: PastChange) => change.path === path)
    .map((change) => [change.old, change.new])

it('names no person and no party of the company that had it before', async () => {
  const near = await db.person(at, ['near_opener'], at.us)
  const rival = await db.person(at, ['near_opener'], at.them)
  const thing = row('thing', { mark: 'M', maker: at.them })
  await did([thing])
  await did(
    [
      changed('thing', thing.id, 1, {
        weight: 1,
        readings: { add: [{ point: 'a', who: rival.userId }] },
      }),
    ],
    rival,
  )
  await did([changed('thing', thing.id, 2, { maker: at.us })])
  const other = { other: true }
  const told = await historyFor(near, 'thing', thing.id)
  expect(valuesAt(told, 'maker')[0]).toEqual([other, { id: at.us, name: 'us' }])
  expect(valuesAt(told, 'readings.who')).toEqual([[null, other]])
  expect(told.operations.map(({ actor }) => actor)).toContainEqual(other)
  const text = JSON.stringify(told)
  for (const secret of [rival.userId, at.them, 'th|em']) expect(text).not.toContain(secret)
  // whoever sees the records of all of them is told who it was
  const all = await historyFor(await db.person(at, ['opener'], null), 'thing', thing.id)
  expect(valuesAt(all, 'maker')[0]).toEqual([
    { id: at.them, name: 'th|em' },
    { id: at.us, name: 'us' },
  ])
  expect(valuesAt(all, 'readings.who')).toEqual([[null, { id: rival.userId, name: 'Test' }]])
})

it('a link whose target was deleted since says so, and only then', async () => {
  const [stays, goes] = ['Stays', 'Goes'].map((name) => row('person', { name, employer: at.us }))
  const thing = row('thing', { mark: 'L', maker: at.us })
  if (stays === undefined || goes === undefined) throw new Error('no people')
  await did([stays, goes, thing])
  const first = (id: string): object => ({ places: { set: [{ slot: 1, id }] } })
  await did([changed('thing', thing.id, 1, first(goes.id))])
  await did([changed('thing', thing.id, 2, first(stays.id))])
  const [there, gone] = [
    { id: stays.id, key: 'Stays', position: 1 },
    { id: goes.id, key: 'Goes', position: 1 },
  ]
  const linked = async (): Promise<readonly unknown[]> =>
    valuesAt(await historyFor(boss, 'thing', thing.id), 'places')
  expect(await linked()).toContainEqual([null, gone])
  await did([erased('person', goes.id, 1)])
  const now = await linked()
  expect(now).toContainEqual([null, there])
  expect(now).toContainEqual([null, { ...gone, deleted: true }])
  expect(now).toContainEqual([{ ...gone, deleted: true }, null])
})

const NAMED = named(WRITE_DEFINITION)
/** As the one who sees all but `hidden`, by another definition than the one it was written with. */
async function told(
  definition: JsonObject,
  id: string,
  { hidden = [], page = { limit: 200 } }: { hidden?: readonly string[]; page?: HistoryPage } = {},
): Promise<RecordHistory> {
  const reads = role({
    records: { thing: ['read'], person: ['read'] },
    hidden_fields: { thing: hidden },
  })
  const own = change(definition, { at: ['roles', 'reader'], set: reads })
  const access = effectiveAccess(compileAccess(own), person(['reader'], { partyId: null }))
  const grant = access.record('thing', 'read')
  const history = await db.write(at, boss, (tx, writer) => {
    const reader = { ...writer, access, models: compileRecords(own) }
    return grant === null ? Promise.resolve(null) : readHistory(tx, reader, grant, id, page)
  })
  if (history === null || history === 'unknown_page') throw new Error('no history')
  return history
}

let things = 0
/** One with something in every kind of place a change can be about. */
async function fullThing(): Promise<{ readonly id: string; readonly first: string }> {
  things += 1
  const people = ['P1', 'P2']
    .map((name) => `${name} ${String(things)}`)
    .map((name) => row('person', { name, employer: at.us }))
  await did(people)
  const [one, two] = people.map(({ id }) => ({ id })) as [{ id: string }, { id: string }]
  const thing = row('thing', {
    ...{
      mark: `M${String(things)}`,
      weight: 2,
      colour: 'red',
      remark: 'said',
      maker: at.us,
      by: null,
    },
    ends: { left: { heat: 'H1', shade: 'blue' } },
    friends: { add: [one, two] },
    crew: { add: [{ ...one, through: { hours: 4 } }] },
    places: { set: [{ slot: 1, ...two }] },
    readings: { add: [{ point: 'a' }, { point: 'b', value: 2 }] },
    limits: { set: { right: { top: 5 } } },
  })
  return { id: thing.id, first: await did([thing]) }
}

it('names every place a change is about, and the options of its choices', async () => {
  const { id } = await fullThing()
  const { fields, lists, operations } = await told(NAMED, id)
  const names = fields.map(({ name, path, position, many }) => [
    ...[path, name['tr'], position ?? null, many ?? null],
  ])
  const rowed = (n: number): string => `thing.readings tr, satır ${String(n)}`
  expect(new Map(names.map((one) => [one[1], one]))).toEqual(
    new Map(
      [
        ['mark', 'thing.mark tr', null, null],
        ['weight', 'thing.weight tr', null, null],
        ['colour', 'thing.colour tr', null, null],
        ['remark', 'thing.remark tr', null, null],
        ['maker', 'thing.maker tr', null, null],
        ['sure', 'thing.sure tr', null, null],
        ['size', 'thing.size tr', null, null],
        ['thing_seq', 'thing.thing_seq tr', null, null],
        ['ends.heat', 'left tr, thing.ends.heat tr', null, null],
        ['ends.shade', 'left tr, thing.ends.shade tr', null, null],
        ['friends', 'thing.friends tr', null, true],
        ['crew', 'thing.crew tr', null, true],
        ['crew.hours', 'thing.crew tr, thing.crew.hours tr', null, null],
        ['crew.note', 'thing.crew tr, thing.crew.note tr', null, null],
        ['places', 'thing.places tr 2', 1, null],
        ['readings', rowed(1), null, null],
        ['readings', rowed(2), null, null],
        ['readings.point', `${rowed(1)}, thing.readings.point tr`, null, null],
        ['readings.point', `${rowed(2)}, thing.readings.point tr`, null, null],
        ['readings.unit', `${rowed(1)}, thing.readings.unit tr`, null, null],
        ['readings.unit', `${rowed(2)}, thing.readings.unit tr`, null, null],
        ['readings.value', `${rowed(2)}, thing.readings.value tr`, null, null],
        ['limits', 'thing.limits tr, right tr', null, null],
        ['limits.top', 'thing.limits tr, right tr, thing.limits.top tr', null, null],
      ].map((one) => [one[1], one]),
    ),
  )
  expect(Object.keys(lists)).toEqual(['colours'])
  expect(lists['colours']?.map((option) => option.label)).toEqual(
    ['red', 'blue', 'old'].map(nameFor),
  )
  expect(operations.map(({ opened }) => opened)).toEqual([true])
})

it('a row that was taken out since is still called by its place', async () => {
  const { id } = await fullThing()
  const { rows } = await db.owner.query<{ id: string }>(
    `select id from record_row where record_id = $1 and field = 'readings' and position = 1`,
    [id],
  )
  await did([changed('thing', id, 1, { readings: { remove: [rows[0]?.id] } })])
  const { operations, fields } = await told(NAMED, id, { page: { limit: 1 } })
  expect(operations[0]?.changes).toMatchObject([
    { path: 'readings', old: { position: 1 }, new: null },
  ])
  expect(fields.map(({ name }) => name['en'])).toEqual(['thing.readings en, row 2'])
})

it('names only what is on the page, and says of an opening that goes on that it is one', async () => {
  const { id, first } = await fullThing()
  await did([changed('thing', id, 1, { weight: 3 })])
  const newest = await told(NAMED, id, { page: { limit: 1 } })
  expect(newest).toMatchObject({ fields: [{ path: 'weight' }], lists: {} })
  expect(newest.operations[0]?.opened).toBeUndefined()
  const cut = await told(NAMED, id, { page: { limit: 3 } })
  expect(cut.operations.at(-1)).toMatchObject({ operationId: first, opened: true })
  expect(cut.fields).toHaveLength(3)
  // whoever is not told when it was opened is not told by this either
  const blind = await told(NAMED, id, { hidden: ['created_at'], page: { limit: 3 } })
  expect(blind.operations.at(-1)).toMatchObject({ operationId: first })
  expect(JSON.stringify(blind)).not.toContain('opened')
})

const gone = (...path: string[]): object => ({
  at: ['record_types', 'thing', ...path],
  remove: true,
})
it.each<[closed: string, without: object, names: readonly string[]]>([
  ['weight', gone('fields', 'weight'), ['weight']],
  ['colour', gone('fields', 'colour'), ['thing.colour']],
  ['crew', gone('fields', 'crew'), ['crew', 'hours']],
  ['crew.hours', gone('fields', 'crew', 'through', 'hours'), ['hours']],
  ['places', gone('fields', 'places'), ['places']],
  ['readings', gone('fields', 'readings'), ['readings', 'satır']],
  ['readings.value', gone('fields', 'readings', 'columns', 'value'), ['readings.value']],
  ['limits', gone('fields', 'limits'), ['limits', 'right']],
  ['ends', gone('field_groups', 'ends'), ['"ends.', 'left']],
  ['ends.shade', gone('field_groups', 'ends', 'fields', 'shade'), ['ends.shade']],
])('%s: hidden it is what it is where there is no such field', async (closed, without, names) => {
  const { id } = await fullThing()
  // what is worked out from it, or asked for because of it, goes with it in both
  const base = change(
    NAMED,
    ...(['counted', 'late_reason'].map((name) => gone('fields', name)) as never[]),
  )
  const answer = await told(base, id, { hidden: [closed] })
  const never = await told(change(base, without as never), id)
  expect(JSON.stringify(answer)).toBe(JSON.stringify(never))
  const open = JSON.stringify(await told(base, id))
  const text = JSON.stringify(answer)
  for (const name of names) {
    expect(open).toContain(name)
    expect(text).not.toContain(name)
  }
})

it('hidden with every field of its list it takes the list with it', async () => {
  const { id } = await fullThing()
  const answer = await told(NAMED, id, { hidden: ['colour', 'ends.shade', 'crew.shade'] })
  expect(answer.lists).toEqual({})
  for (const name of ['colours', 'blue']) expect(JSON.stringify(answer)).not.toContain(name)
})

it('a value of a type the field no longer has is not told as if there had been none', async () => {
  const { id } = await fullThing()
  await did([changed('thing', id, 1, { remark: 'more' })])
  const other = change(NAMED, {
    at: ['record_types', 'thing', 'fields', 'remark', 'type'],
    set: 'number',
  })
  const history = await told(other, id, { page: { limit: 1 } })
  expect(valuesAt(history, 'remark')).toEqual([[{ unshown: true }, { unshown: true }]])
})
