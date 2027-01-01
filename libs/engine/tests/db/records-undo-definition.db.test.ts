// Undoing an operation when the definition of the project is another one by now (decision 0019 §6, step 5): the old
// values are asked of the definition of today, those beside a link and in the row of a table as well, and what does not
// fit stays and is told.
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, listOperations } from '../../src/index.ts'
import type { Access, Undid } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import { f } from '../records/made-up.ts'
import { NO_DOUBTS, change as withChange } from '../support.ts'
import { recordOf } from './write-checks.ts'
import {
  changed,
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  WRITE_DEFINITION,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
})

async function did(rows: readonly RequestRow[]): Promise<string> {
  const wrote = await db.write(at, boss, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const accessUnder = (definition: JsonObject): Access =>
  effectiveAccess(compileAccess(definition), {
    ...{ accountOwner: false, isMember: true, roleKeys: ['opener'], partyId: at.us },
    people: null,
  })
const under = (definition: JsonObject, operation: string): Promise<Undid> =>
  db.write(at, boss, (tx, writer) =>
    undoing(operation)(tx, {
      ...{ ...writer, models: compileRecords(definition), access: accessUnder(definition) },
    }),
  )
async function offeredUnder(definition: JsonObject, id: string): Promise<boolean | undefined> {
  const viewer = {
    access: accessUnder(definition),
    people: null,
    models: NO_DOUBTS,
    userId: boss.userId,
  }
  const listed = await db.write(at, boss, (tx) => listOperations(tx, viewer, { limit: 50 }, at))
  return listed.find((one) => one.id === id)?.canRevert
}
/** Undone when 'thing' has these fields: how many records changed, and 'code path[item]' of what stays. */
async function undoneWith(
  operation: string,
  ...fields: readonly (readonly [string, object])[]
): Promise<readonly unknown[]> {
  const ops = fields.map(([name, set]): FixtureOp => ({
    ...{ at: ['record_types', 'thing', 'fields', name], set },
  }))
  const undid = await under(withChange(WRITE_DEFINITION, ...ops), operation)
  if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
  const { records, skipped } = undid
  return [
    records,
    ...skipped.flatMap(({ code, fields: at, whole }) =>
      at.map(({ path, item }) => `${whole ? 'whole ' : ''}${code} ${path}[${item ?? ''}]`),
    ),
  ]
}
interface Member {
  readonly id: string
  readonly field: string
}
const linksOf = async (id: string, field: string): Promise<readonly string[]> =>
  (await recordOf(db.owner, id)).links.filter((l: Member) => l.field === field).map((l) => l.id)

const SHADE_NEEDED = f('choice', { options: 'colours', required: true })
const PHOTO_NEEDED = f('photo', { required: true })

describe('fields and links', () => {
  it('a field that is gone, one of another form, and an option out of use', async () => {
    const thing = row('thing', {
      ...{ mark: 'M1', weight: 5.25, remark: 'r', colour: 'red', size: 's', day: '2026-01-01' },
      ...{ crew: { add: [] }, by: null },
    })
    await did([thing])
    const operation = await did([
      changed('thing', thing.id, 1, {
        ...{ weight: 6, remark: 'q', colour: 'blue', size: 'm', day: '2026-01-02', code: 'AB-1' },
      }),
    ])
    const field = (name: string): string[] => ['record_types', 'thing', 'fields', name]
    const definition = withChange(
      WRITE_DEFINITION,
      { at: field('weight'), set: f('number', { decimals: 1 }) },
      { at: field('remark'), remove: true },
      { at: field('code'), set: f('text', { required: true }) },
      { at: field('size'), set: f('sequence', { pattern: 'S-{000}' }) },
      {
        at: ['option_lists', 'colours', 'items'],
        set: [
          { id: 'red', label: { tr: 'x', en: 'x' }, order: 1, active: false },
          { id: 'blue', label: { tr: 'x', en: 'x' }, order: 2, active: true },
        ],
      },
    )
    const canRevert = await offeredUnder(definition, operation)
    const undid = await under(definition, operation)
    if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
    // and that was offered, although nobody writes `size` any more
    expect(canRevert).toBe(true)
    expect(undid.skipped).toEqual([
      {
        ...{ type: 'thing', id: thing.id, code: 'invalid', whole: false },
        fields: [{ path: 'size' }, { path: 'weight' }, { path: 'code' }],
      },
      { type: 'thing', id: thing.id, code: 'field_gone', whole: false, fields: [] },
    ])
    expect((await recordOf(db.owner, thing.id)).data).toMatchObject({
      ...{ weight: 6, remark: 'q', colour: 'red', size: 'm', day: '2026-01-01', code: 'AB-1' },
    })
  })

  it('a link that has to be there, and one to records of another type', async () => {
    const box = row('box', { box_no: 'B1' })
    const [a, b] = [row('thing', { mark: 'M1' }), row('thing', { mark: 'M2', twin: null })]
    await did([box, a, b])
    const first = await did([changed('thing', a.id, 1, { box: { id: box.id } })])
    const field = ['record_types', 'thing', 'fields', 'box']
    const needed = withChange(WRITE_DEFINITION, {
      at: field,
      set: f('link', { to: 'box', required: true }),
    })
    expect(await under(needed, first)).toMatchObject({
      skipped: [{ code: 'invalid', fields: [{ path: 'box' }] }],
    })
    const linked = await did([changed('thing', b.id, 1, { twin: { id: a.id } })])
    const away = await did([changed('thing', b.id, 2, { twin: null })])
    const other = withChange(WRITE_DEFINITION, {
      at: ['record_types', 'thing', 'fields', 'twin'],
      set: f('link', { to: 'box' }),
    })
    expect(await under(other, away)).toMatchObject({
      skipped: [{ code: 'invalid', fields: [{ path: 'twin' }] }],
    })
    expect(linked).not.toBe('')
  })
})

describe('what comes back beside a link and in a table', () => {
  /** A thing whose links or rows one operation takes away. */
  async function without(values: object, changes: object): Promise<readonly [string, string]> {
    const thing = row('thing', { mark: 'M1', ...values })
    await did([thing])
    return [thing.id, await did([changed('thing', thing.id, 1, changes)])]
  }
  const staff = async (): Promise<readonly [string, string]> => {
    const [a, b] = ['A', 'B'].map((name) => row('person', { name, employer: at.us }))
    if (a === undefined || b === undefined) throw new Error('nobody')
    await did([a, b])
    return [a.id, b.id]
  }

  it('two links do not come back into a field that has one by now', async () => {
    const [a, b] = await staff()
    const [thing, operation] = await without(
      { friends: { replace: [{ id: a }, { id: b }] } },
      { friends: { replace: [] } },
    )
    const single = ['friends', f('link', { to: 'person' })] as const
    expect(await undoneWith(operation, single)).toEqual([0, 'too_many friends[]'])
    expect(await linksOf(thing, 'friends')).toEqual([])
    // one of them does
    const [other, one] = await without(
      { mark: 'M2', friends: { replace: [{ id: a }] } },
      { friends: { replace: [] } },
    )
    expect(await undoneWith(one, single)).toEqual([1])
    expect(await linksOf(other, 'friends')).toHaveLength(1)
  })

  it('nor into a place that is there no more', async () => {
    const [a, b] = await staff()
    const set = [
      { slot: 0, id: a },
      { slot: 3, id: b },
    ]
    const [thing, operation] = await without(
      { places: { set } },
      { places: { set: set.map(({ slot }) => ({ slot, id: null })) } },
    )
    const fewer = f('link', { to: 'person', many: true, max: 3, slots: true })
    expect(await undoneWith(operation, ['places', fewer])).toEqual([1, 'invalid places[]'])
    const { links } = await recordOf(db.owner, thing)
    expect(links.map((l) => [l.position, l.to_id])).toEqual([[0, a]])
  })

  const crew = (through: object): object => f('link', { to: 'person', many: true, through })
  it.each<[string, object, boolean]>([
    ['one of another form', { hours: f('text'), note: f('text') }, false],
    ['one the engine writes', { hours: f('sequence', { pattern: '{000}' }) }, false],
    ['one that is needed and empty', { hours: f('number'), shade: SHADE_NEEDED }, false],
    ['one that is there no more', { note: f('text') }, true],
    ['a file nobody can send yet', { hours: f('number'), proof: PHOTO_NEEDED }, true],
  ])('an extra field of a link: %s', async (_what, through, comes) => {
    const [a] = await staff()
    const thing = row('thing', { mark: 'M1', crew: { add: [{ id: a, through: { hours: 3 } }] } })
    await did([thing])
    const [link = ''] = await linksOf(thing.id, 'crew')
    const operation = await did([changed('thing', thing.id, 1, { crew: { remove: [link] } })])
    expect(await undoneWith(operation, ['crew', crew(through)])).toEqual(
      comes ? [1] : [0, `invalid crew[${link}]`],
    )
    expect(await linksOf(thing.id, 'crew')).toEqual(comes ? [link] : [])
  })

  const readings = (columns: object, more = {}): object =>
    f('table', { rows: 'free', columns, ...more })
  it.each<[string, object, boolean]>([
    ['one of another form', { point: f('text'), value: f('text') }, false],
    ['one that is needed and empty', { point: f('text'), shade: SHADE_NEEDED }, false],
    ['one that is there no more', { point: f('text') }, true],
    ['a file nobody can send yet', { point: f('text'), proof: PHOTO_NEEDED }, true],
  ])('a cell of a row: %s', async (_what, columns, comes) => {
    const thing = row('thing', { mark: 'M1', readings: { add: [{ point: 'a', value: 1 }] } })
    await did([thing])
    const [{ row_key: key } = { row_key: '' }] = (await recordOf(db.owner, thing.id)).rows
    const operation = await did([changed('thing', thing.id, 1, { readings: { remove: [key] } })])
    expect(await undoneWith(operation, ['readings', readings(columns)])).toEqual(
      comes ? [1] : [0, `invalid readings[${key}]`],
    )
    expect((await recordOf(db.owner, thing.id)).rows).toHaveLength(comes ? 1 : 0)
  })

  it('a table that was empty and needs a row by now keeps those it has', async () => {
    const [thing, operation] = await without({}, { weight: 2, readings: { add: [{ point: 'a' }] } })
    const needed = readings({ point: f('text') }, { required: true })
    expect(await undoneWith(operation, ['readings', needed])).toEqual([1, 'invalid readings[]'])
    expect((await recordOf(db.owner, thing)).rows).toHaveLength(1)
  })
})

it('a record of a type that cannot be written stays as a whole', async () => {
  const thing = row('thing', { mark: 'M1', weight: 1 })
  const box = row('box', { box_no: 'B1' })
  await did([thing, box])
  const operation = await did([
    changed('thing', thing.id, 1, { weight: 2 }),
    changed('box', box.id, 1, { box_no: 'B2' }),
  ])
  const definition = withChange(WRITE_DEFINITION, {
    at: ['record_types', 'thing', 'fields', 'code'],
    set: f('text', { pattern: '(' }),
  })
  expect(await under(definition, operation)).toMatchObject({
    records: 1,
    skipped: [{ type: 'thing', id: thing.id, code: 'type_not_ready', whole: true, fields: [] }],
  })
  expect((await recordOf(db.owner, thing.id)).data).toMatchObject({ weight: 2 })
})
