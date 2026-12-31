// 0041_places_and_group_fields.sql against the plans of the engine themselves (decision 0031, "6b-5'in tarifi", Parça B):
// the places of the ready packages get other names, more come, the last one goes, and a field comes into the group, as
// planEditPlaces and planAddGroupField of libs/engine write it. The engine is read from its source, as in
// column-archive-ready.test.ts.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compileAccess,
  compileRecords,
  planAddGroupField,
  planArrange,
  planEditPlaces,
  tableLayout,
} from '../../libs/engine/src/index.ts'
import type { EditPlaces, WithoutPlace } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})
afterAll(() => teardown([owner], db))

const real = readRealDefinition()
type Definition = typeof real
const [VIEW, FIELD] = ['weld_log_grid', 'welders']
const asked = async (name: string, before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query(`select * from ${name}($1, $2)`, [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const OTHERS = [
  ...['app_table_added_field', 'app_table_renamed_field', 'app_table_archived_field'],
  ...[
    'app_table_restored_field',
    'app_table_arranged',
    'app_card_arranged',
    'app_table_options_edited',
  ],
]
const edited = (before: Definition, what: Partial<EditPlaces>): Definition => {
  const plan = planEditPlaces(before, {
    ...{ view: VIEW, field: FIELD, names: [], added: [], removesLast: false },
    ...what,
  })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan.definition
}

describe('the places of the ready packages, as the engine plans them', () => {
  it.each<[string, Partial<EditPlaces>, readonly number[], readonly number[]]>([
    ['another heading', { names: [{ place: 0, group: 'Hot' }] }, [], []],
    [
      'a heading another place has',
      { names: [{ place: 3, group: 'Root', label: 'Welder 3' }] },
      [],
      [],
    ],
    [
      'two that are added',
      {
        added: [
          { group: 'Fill', label: 'Welder 1', after: 'welders[1]' },
          { group: 'Root', label: 'Welder 3', after: 'welders[1]' },
        ],
      },
      [4, 5],
      [],
    ],
    ['the last one that goes', { names: [{ place: 0, label: 'W1' }], removesLast: true }, [], [3]],
  ])('%s', async (_name, what, added, removed) => {
    const after = edited(real, what)
    const row = { type: 'weld', field: FIELD, added, removed }
    expect(await asked('app_table_places_edited', real, after)).toEqual([row])
    for (const other of OTHERS) expect(await asked(other, real, after), other).toEqual([])
  })

  it('the last one that goes out of an arrangement', async () => {
    const compiled = compileAccess(real)
    const layout = tableLayout(real, VIEW, compiled, compileRecords(real))
    if (layout === null) throw new Error('no layout')
    const paths = layout.columns.flatMap((one) => (one.frozen === true ? [] : [one.path]))
    const order = [...paths.filter((path) => path !== 'welders[3]'), 'welders[3]']
    const plan = planArrange(
      real,
      { view: VIEW, order, hidden: ['welders[3]'], taken: [] },
      '3f9a0c71be24',
      compiled,
    )
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const after = edited(plan.definition, { removesLast: true })
    expect(await asked('app_table_places_edited', plan.definition, after)).toEqual([
      { type: 'weld', field: FIELD, added: [], removed: [3] },
    ])
  })
})

describe('a field in the group of the ready packages, as the engine plans it', () => {
  it('and a second one behind it', async () => {
    let before = real
    const ids = ['0123456789ab', 'ba9876543210']
    const columns = [
      { label: 'Certificate no', type: 'text' },
      { label: 'Checked', type: 'choice', options: ['Yes', 'No'] },
    ] as readonly WithoutPlace[]
    for (const [i, column] of columns.entries()) {
      const id = ids[i] ?? ''
      const plan = planAddGroupField(
        before,
        { view: VIEW, group: 'sides', column },
        { field: `field_${id}`, list: `list_${id}` },
        { accountOwner: true, isMember: true, roleKeys: [], partyId: null, people: 'manager' },
      )
      if (!plan.ok) throw new Error(JSON.stringify(plan))
      const row = { type: 'weld', field: `sides.field_${id}` }
      expect(await asked('app_table_added_field', before, plan.definition)).toEqual([row])
      for (const other of [...OTHERS.slice(1), 'app_table_places_edited'])
        expect(await asked(other, before, plan.definition), other).toEqual([])
      before = plan.definition
    }
  })
})
