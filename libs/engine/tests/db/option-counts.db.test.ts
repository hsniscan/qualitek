// In how many records an option is written, and in how many rows of a rule table (decision 0031, 6b-4; K57, K59 and
// decision 180). What is counted by hand here is what stands in the lists of the test, never what the SQL finds.
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lookedUpFields, optionCounts, optionFields, ruleRows } from '../../src/index.ts'
import type { OptionField } from '../../src/index.ts'
import { FILLED } from '../records/filled-types.ts'
import { f, RECORDS } from '../records/made-up.ts'
import { change } from '../support.ts'
import { random } from './random-world.ts'
import { insertAll, link, openTestDatabase, record } from './world.ts'
import type { Json, TestDatabase, TestLink, TestRecord, World } from './world.ts'

const LONG = `n${'o'.repeat(63)}`
/** The things of the model tests take a colour in every way there is; a table of theirs has one now as well. */
const DEFINITION: JsonObject = change(
  RECORDS,
  ...FILLED,
  {
    at: ['record_types', 'thing', 'fields', 'readings', 'columns', 'tint'],
    set: f('choice', { options: 'colours' }),
  },
  { at: ['record_types', 'job', 'fields', LONG], set: f('choice', { options: 'colours' }) },
)
const FIELDS = optionFields(DEFINITION, 'colours')
const HUES = ['blue', 'red', 'old']

interface Row {
  readonly of: string
  readonly field: string
  readonly data: Json
  readonly deleted: boolean
}
let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

async function addRows(world: World, rows: readonly Row[]): Promise<void> {
  const now = new Date()
  await insertAll(
    db.owner,
    `record_row (account_id, project_id, record_id, field, row_key, data, created_by, deleted_at, deleted_by)`,
    [...['uuid', 'uuid', 'uuid', 'text', 'text', 'jsonb', 'uuid', 'timestamptz', 'uuid']],
    rows.map(({ of, field, data, deleted }) => [
      ...[world.accountId, world.projectId, of, field, randomUUID(), JSON.stringify(data)],
      ...[world.userId, ...(deleted ? [now, world.userId] : [null, null])],
    ]),
  )
}
const counts = (
  world: World,
  options: readonly string[] = HUES,
  fields: readonly OptionField[] = FIELDS,
): Promise<readonly number[]> =>
  db.inScope(world, (tx) => optionCounts(tx, world.projectId, fields, options))

const thing = (data: Json, more: Partial<TestRecord> = {}): TestRecord =>
  record('thing', { data, ...more })

describe('the records an option is written in', () => {
  it('every way a field takes one is asked, and of the rule table its own', () => {
    const text = FIELDS.map(({ type, in: where, field, part }) =>
      [type, where, field, ...(part === null ? [] : [part])].join(' '),
    )
    expect(text.toSorted()).toEqual(
      [
        ...['thing record colour', 'thing record colours', 'thing link crew shade'],
        ...['thing table readings tint', 'thing group ends shade'],
        ...['norm record kinds', 'seam record kind', `job record ${LONG}`],
      ].toSorted(),
    )
  })

  it.each<[string, Json]>([
    ['one', { colour: 'red' }],
    ['one of several', { colours: ['blue', 'red'] }],
    ['one of a field that takes several, written before it did', { colours: 'red' }],
    ['in an item of a group', { ends: { left: { heat: 'red' }, right: { shade: 'red' } } }],
    ['twice in the record', { colour: 'red', colours: ['red'], ends: { left: { shade: 'red' } } }],
  ])('%s', async (_what, data) => {
    const world = await db.project([])
    await db.add(world, [thing(data), thing({ colour: null, mark: 'red' }), thing({})])
    expect(await counts(world, ['red'])).toEqual([1])
    // a type without links and tables of its own is asked in another way
    const within = FIELDS.filter((one) => one.in === 'record' || one.in === 'group')
    expect(await counts(world, ['red'], within)).toEqual([1])
  })

  it('beside a link and in a row of a table, however often: it is one record', async () => {
    const world = await db.project([])
    const [linked, tabled, plain] = [thing({ colour: 'red' }), thing({}), thing({})]
    const [one, two] = [record('person'), record('person')]
    const through = { shade: 'red', hours: 1 }
    await db.add(
      world,
      [linked, tabled, plain, one, two],
      [
        ...[one, two].map((to) => link(linked, 'crew', to, { through })),
        // of a link that was taken away, and of another field
        link(plain, 'crew', one, { through, deleted: true }),
        link(plain, 'friends', two, { through }),
      ],
    )
    const row = (of: TestRecord, more: Partial<Row> = {}): Row => ({
      ...{ of: of.id, field: 'readings', data: { tint: 'red' }, deleted: false, ...more },
    })
    await addRows(world, [
      ...[row(tabled), row(tabled), row(plain, { deleted: true })],
      ...[row(plain, { field: 'limits' }), row(plain, { data: { point: 'red' } })],
    ])
    expect(await counts(world, ['red', 'blue'])).toEqual([2, 0])
  })

  it('not in the bin, not of another project, not of a type that has no such field', async () => {
    const [world, other] = [await db.project([]), await db.project([])]
    await db.add(world, [
      ...[thing({ colour: 'red' }), thing({ colour: 'red' }, { deleted: true })],
      ...[record('box', { data: { colour: 'red' } }), record('seam', { data: { kind: 'red' } })],
    ])
    await db.add(other, [thing({ colour: 'red' }), thing({ colour: 'blue' })])
    // the things and the seams together
    expect(await counts(world)).toEqual([0, 2, 0])
    expect(await counts(other)).toEqual([1, 1, 0])
  })

  it('of a group alone', async () => {
    const world = await db.project([])
    await db.add(world, [thing({ colour: 'red', ends: { left: { shade: 'blue' } } }), thing({})])
    const inGroup = FIELDS.filter((one) => one.in === 'group')
    expect(await counts(world, HUES, inGroup)).toEqual([1, 0, 0])
  })

  it('in the order they are asked in; nothing asked is nothing said', async () => {
    const world = await db.project([])
    await db.add(world, [thing({ colour: 'old' }), thing({ colours: ['old', 'red'] })])
    expect(await counts(world, ['old', 'red', 'no_such'])).toEqual([2, 1, 0])
    expect(await counts(world, [])).toEqual([])
    expect(await counts(world, HUES, [])).toEqual([0, 0, 0])
  })

  it('also of a field whose id is too long for a name in the database', async () => {
    const world = await db.project([])
    await db.add(world, [record('job', { data: { [LONG]: 'red', [LONG.slice(0, 63)]: 'blue' } })])
    expect(await counts(world)).toEqual([0, 1, 0])
  })

  it('a value left from another definition stops nothing', async () => {
    const world = await db.project([])
    const odd = [7, true, { red: 1 }, [['red'], 1], []]
    await db.add(world, [
      ...odd.map((colour) => thing({ colour })),
      ...odd.map((ends) => thing({ ends })),
      thing({ colours: 'red', ends: { left: 'red' } }),
    ])
    expect(await counts(world, ['red'])).toEqual([1])
  })

  it('at random, as counted by hand', async () => {
    const next = random(180)
    const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
    const chance = (share: number): boolean => next() < share
    for (let round = 0; round < 5; round += 1) {
      const world = await db.project([])
      const people = [record('person'), record('person')]
      const byHand = new Map(HUES.map((hue) => [hue, new Set<string>()]))
      const [things, links, rows]: [TestRecord[], TestLink[], Row[]] = [[], [], []]
      for (let i = 0; i < 60; i += 1) {
        const deleted = chance(0.2)
        const said: string[] = []
        const hue = (counted = true): string => {
          const one = pick(HUES)
          if (counted) said.push(one)
          return one
        }
        const data = {
          ...(chance(0.4) ? { colour: hue() } : {}),
          ...(chance(0.4) ? { colours: chance(0.3) ? [] : [hue(), hue()] } : {}),
          ...(chance(0.4) ? { ends: { left: { shade: hue() }, right: { heat: hue(false) } } } : {}),
          remark: hue(false),
        }
        const one = thing(data, { deleted })
        things.push(one)
        for (const to of people) {
          if (chance(0.7)) continue
          const isGone = chance(0.3)
          links.push(link(one, 'crew', to, { through: { shade: hue(!isGone) }, deleted: isGone }))
        }
        for (let k = 0; k < 2; k += 1) {
          if (chance(0.7)) continue
          const isGone = chance(0.3)
          const tint = hue(!isGone)
          rows.push({ of: one.id, field: 'readings', data: { tint }, deleted: isGone })
        }
        if (!deleted) for (const name of said) byHand.get(name)?.add(one.id)
      }
      await db.add(world, [...people, ...things], links)
      await addRows(world, rows)
      expect(await counts(world)).toEqual(HUES.map((name) => byHand.get(name)?.size))
    }
  })
})

describe('the rows of a rule table', () => {
  const asked = lookedUpFields(DEFINITION, 'colours')
  const rowsOf = (world: World, options: readonly string[]): ReturnType<typeof ruleRows> =>
    db.inScope(world, (tx) => ruleRows(tx, world.projectId, asked, options))

  it('that look for the option are counted: not those in the bin, nor what the rules are for', async () => {
    expect(asked).toEqual([{ type: 'norm', in: 'record', field: 'kinds', part: null }])
    const world = await db.project([])
    const norm = (kinds: unknown, more: Partial<TestRecord> = {}): TestRecord =>
      record('norm', { data: { kinds }, ...more })
    await db.add(world, [
      ...[norm(['red']), norm(['blue', 'red']), norm([]), norm(['old'], { deleted: true })],
      ...[record('seam', { data: { kind: 'old' } }), thing({ colour: 'old' })],
    ])
    expect(await rowsOf(world, ['red', 'old', 'blue'])).toEqual([
      { option: 'red', type: 'norm', rows: 2 },
      { option: 'blue', type: 'norm', rows: 1 },
    ])
    expect(await rowsOf(world, ['old'])).toEqual([])
    expect(await rowsOf(world, [])).toEqual([])
  })
})
