// The texts that do not fit their fields, group by group (decision 0034 §4a, contract §6), against a real database. What a
// person does not see is in no group, no number and not in `more`. The types are made up.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { countRecords, TEXT_GROUPS, textGroups } from '../../src/index.ts'
import type { TextGroups } from '../../src/index.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  restored,
  row,
  WRITE_DEFINITION,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const all = ['read', 'create', 'update', 'delete']
const sheets = { records: { sheet: all, tag: all } }
const DEFINITION = change(
  WRITE_DEFINITION,
  {
    at: ['record_types', 'tag'],
    set: { label, module: 'jobs', key: ['no'], fields: { no: f('text', { required: true }) } },
  },
  {
    at: ['record_types', 'sheet'],
    set: {
      ...{ label, module: 'jobs', key: ['no'], party_field: 'holder' },
      fields: {
        no: f('text', { required: true }),
        holder: f('party'),
        day: f('date'),
        tag: f('link', { to: 'tag' }),
        crew: f('link', { to: 'tag', many: true, slots: true, max: 3 }),
      },
      field_groups: {
        tests: { ...{ label, repeat_over: 'sides' }, fields: { paper: f('date') } },
      },
    },
  },
  { at: ['roles', 'main'], set: role(sheets) },
  { at: ['roles', 'sub'], set: role({ ...sheets, party_scope: 'own' }) },
  { at: ['roles', 'blind'], set: role({ ...sheets, hidden_fields: { sheet: ['day', 'tag'] } }) },
  { at: ['roles', 'no_firm'], set: role({ ...sheets, hidden_fields: { sheet: ['holder'] } }) },
  { at: ['roles', 'tags'], set: role({ records: { tag: all } }) },
)

let db: WriteDatabase
let at: WriteProject
let main: Writer
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  main = await db.person(at, ['main'])
})

const sheet = (holder: string | null, texts: Record<string, string>): NewRow => ({
  ...row('sheet', { no: randomUUID().slice(0, 8), ...(holder === null ? {} : { holder }) }),
  texts,
})
const did = async (rows: readonly RequestRow[], place = at, who = main): Promise<void> => {
  expect(refusalsOf(await db.write(place, who, opening(rows)))).toEqual([])
}
const read = (who: Writer, place = at): Promise<TextGroups> =>
  db.write(place, who, (tx, reader) => {
    const grant = reader.access.record('sheet', 'read')
    if (grant === null) throw new Error('no grant')
    return textGroups(tx, reader, grant)
  })
/** 'path kind text firm count', in the order of the answer. */
const told = async (who: Writer, place = at): Promise<readonly string[]> => {
  const { groups, more } = await read(who, place)
  expect(more).toBe(false)
  return groups.map(({ path, kind, text, party, count }) =>
    [path, kind, text, party?.name ?? '-', count].join(' '),
  )
}

it('has none where every text fits', async () => {
  expect(await read(main)).toEqual({ groups: [], more: false })
  await did([sheet(at.us, {})])
  expect(await read(main)).toEqual({ groups: [], more: false })
})

it('groups by field, text and firm, the largest first', async () => {
  await did([
    sheet(at.us, { tag: 'T-9', day: 'K-14' }),
    sheet(at.us, { tag: 'T-9', 'crew[1]': 'T-9' }),
    sheet(at.them, { tag: 'T-9', 'left.paper': '?' }),
    sheet(null, { day: 'K-14' }),
    sheet(at.us, { tag: 'T-8' }),
  ])
  expect(await told(main)).toEqual([
    'tag undefined T-9 us 2',
    'crew[1] undefined T-9 us 1',
    'day unfit K-14 us 1',
    'day unfit K-14 - 1',
    'left.paper unfit ? th|em 1',
    'tag undefined T-8 us 1',
    'tag undefined T-9 th|em 1',
  ])
  expect((await read(main)).groups[0]?.party).toEqual({ id: at.us, name: 'us' })
})

it('counts for a company its own records alone', async () => {
  const sub = await db.person(at, ['sub'])
  await did([
    sheet(at.us, { tag: 'T-9' }),
    sheet(at.them, { tag: 'T-9' }),
    sheet(at.them, { tag: 'theirs', day: 'theirs' }),
    sheet(null, { tag: 'of nobody' }),
  ])
  expect(await told(sub)).toEqual(['tag undefined T-9 us 1'])
})

it('says nothing of a closed field, and a closed firm does not divide a group', async () => {
  await did([
    sheet(at.us, { day: 'A', tag: 'B', 'crew[0]': 'C' }),
    sheet(at.them, { day: 'A', 'crew[0]': 'C' }),
  ])
  // two firms with as many stand in the order of their ids, which are made anew each time
  expect([...(await told(await db.person(at, ['blind'])))].sort()).toEqual([
    'crew[0] undefined C th|em 1',
    'crew[0] undefined C us 1',
  ])
  expect(await told(await db.person(at, ['no_firm']))).toEqual([
    'crew[0] undefined C - 2',
    'day unfit A - 2',
    'tag undefined B - 1',
  ])
})

it('leaves a field out that is seen on some of the records only, as the filter does', async () => {
  // every record without the day, and their own with it
  const some = await db.person(at, ['blind', 'sub'])
  await did([sheet(at.us, { day: 'A' }), sheet(at.them, { day: 'A', 'crew[0]': 'C' })])
  expect(await told(some)).toEqual(['crew[0] undefined C th|em 1'])
})

it('gives as many records as the filter by a text finds', async () => {
  await did([sheet(at.us, { tag: 'A', day: 'B' }), sheet(at.them, { tag: 'A' })])
  const sub = await db.person(at, ['sub'])
  for (const who of [main, sub]) {
    const { groups } = await read(who)
    const inTags = groups.filter(({ path }) => path === 'tag').reduce((n, g) => n + g.count, 0)
    const found = await db.write(at, who, (tx, reader) => {
      const grant = reader.access.record('sheet', 'read')
      if (grant === null) throw new Error('no grant')
      return countRecords(tx, reader, { read: grant }, { filter: { has_text: 'tag' } })
    })
    expect(found).toEqual({ ok: true, count: inTags })
  }
})

it('knows nothing of another project', async () => {
  const other = await db.project()
  const stranger = await db.person(other, ['main'])
  await did([sheet(at.us, { tag: 'ours' })])
  await did([sheet(other.us, { tag: 'elsewhere' })], other, stranger)
  expect(await told(main)).toEqual(['tag undefined ours us 1'])
  expect(await told(stranger, other)).toEqual(['tag undefined elsewhere us 1'])
})

it('loses a text when a value is written there, and a record in the bin', async () => {
  const other = row('tag', { no: 'T-1' })
  const [one, two] = [sheet(at.us, { tag: 'A', day: 'B' }), sheet(at.us, { tag: 'A' })]
  await did([other, one, two])
  await did([changed('sheet', one.id, 1, { tag: { id: other.id } })])
  expect(await told(main)).toEqual(['day unfit B us 1', 'tag undefined A us 1'])
  await did([erased('sheet', two.id, 1)])
  expect(await told(main)).toEqual(['day unfit B us 1'])
  await did([restored('sheet', two.id)])
  expect(await told(main)).toEqual(['day unfit B us 1', 'tag undefined A us 1'])
})

it('gives so many groups and says that there are more only to whoever sees more', async () => {
  const numbered = (n: number): string => String(n).padStart(3, '0')
  const theirs = Array.from({ length: TEXT_GROUPS }, (_v, n) =>
    sheet(at.them, { day: numbered(n) }),
  )
  await did(theirs)
  expect(await read(main)).toMatchObject({ more: false })
  await did([sheet(at.us, { day: 'last' }), sheet(at.them, { day: '007' })])
  const { groups, more } = await read(main)
  expect(more).toBe(true)
  expect(groups).toHaveLength(TEXT_GROUPS)
  expect(groups.slice(0, 2)).toMatchObject([
    { text: '007', count: 2 },
    { text: '000', count: 1 },
  ])
  expect(await told(await db.person(at, ['sub']))).toEqual(['day unfit last us 1'])
})
