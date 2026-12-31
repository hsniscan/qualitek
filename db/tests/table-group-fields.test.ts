// What 0041_places_and_group_fields.sql takes for one more field in a group, even if the server is wrong (decision
// 0031, "6b-5'in tarifi", Parça B; K83 to K85): app_table_added_field names it as the history and the lists of the roles
// do, <group>.<field>. What a field by itself may be is asked in table-design.test.ts and table-column-kinds.test.ts, and
// neither has changed. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { edited, editedBy, inside, merged, outside } from './helpers/archive-change.ts'
import type { Part } from './helpers/archive-change.ts'
import { install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { writeUndo } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  FIELD,
  TABLE,
  TYPE,
  currentDocument,
  tableFlow,
  withTable,
  writeColumn,
} from './helpers/table-change.ts'
import type { Document, TableChanged } from './helpers/table-change.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})
afterAll(() => teardown([app, owner], db))

const GROUP = 'sides'
const PATH = `${GROUP}.${FIELD}`
const only = (...fields: readonly string[]): Part => ({ [TYPE]: fields })
const may = (...actions: readonly string[]): Part => ({ records: { [TYPE]: ['read', ...actions] } })
const both = (name: string): Part => ({ tr: name, en: name })

/** The house, then the four ways a role outside it may name the whole group. */
const ROLES: Readonly<Record<string, Part>> = {
  boss: inside({ definition: 'edit', manage_users: true, ai_spend: true }),
  lists_field: inside({ visible_fields: only('number') }),
  lists_group: inside({ visible_fields: only('number', GROUP) }),
  reads: outside(may()),
  writes: outside(may('update')),
  no_records: outside({ records: { other_record: ['read'] } }),
  group_shown: outside({ ...may('update'), visible_fields: only('number', GROUP) }),
  group_hidden: outside({ ...may('update'), hidden_fields: only(GROUP) }),
  group_read_only: outside({ ...may('update'), readonly_fields: only(GROUP) }),
}
const item = (id: string): Part => ({ id, label: both(id) })
const INNER: readonly string[] = ['record_types', TYPE, 'field_groups', GROUP, 'fields']
const TABLES = withTable(ROLES)
const BEFORE: Part = {
  ...TABLES,
  modules: { sample: {}, lab: {} },
  option_lists: { sample_sides: { label: both('Sides'), items: [item('side_1'), item('side_2')] } },
  record_types: merged(TABLES.record_types, [TYPE], {
    field_groups: {
      [GROUP]: {
        ...{ label: both('Material'), repeat_over: 'sample_sides' },
        fields: { heat: { type: 'text', label: both('Heat') } },
      },
      worked: {
        ...{ label: both('Rates'), repeat_over: 'sample_sides' },
        fields: { rate: { type: 'computed', label: both('Rate') } },
      },
    },
  }),
}
const FILTERS = ['views', TABLE, 'filters']
const NAMED = [`side_1.${FIELD}`, `side_2.${FIELD}`]
const def = (over: Part = {}): Part => ({
  ...{ type: 'text', label: both('Certificate no'), custom: true, order: 1 },
  ...over,
})
type Open = Readonly<Record<string, 'see' | 'write'>>
const listed = (role: Part, list: string): Part => {
  const all = (role[list] ?? {}) as Readonly<Record<string, readonly string[]>>
  return { ...role, [list]: { ...all, [TYPE]: [...(all[TYPE] ?? []), PATH] } }
}
/** As planAddGroupField writes it (withRoles, libs/engine/src/tables/open.ts). */
function withRoles(before: Part, open: Open = {}): Part {
  const roles = Object.entries(before['roles'] as Readonly<Record<string, Part>>).map(
    ([id, role]) => {
      const isHouse = role['party_scope'] === 'all' && role['party_kind'] === 'main_contractor'
      const right = open[id]
      if (!isHouse && right === undefined) return [id, listed(role, 'hidden_fields')] as const
      const shown = (role['visible_fields'] as Part | undefined)?.[TYPE] as string[] | undefined
      const seen =
        shown === undefined || shown.includes(GROUP) ? role : listed(role, 'visible_fields')
      return [id, right === 'see' ? listed(seen, 'readonly_fields') : seen] as const
    },
  )
  return { ...before, roles: Object.fromEntries(roles) }
}
const withInner = (field: Part = def(), open: Open = {}, before: Part = BEFORE): Part =>
  editedBy(edited(withRoles(before, open), [...INNER, FIELD], field), FILTERS, (all) => [
    ...all,
    ...NAMED,
  ])

const added = async (before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_table_added_field($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const FOUND = [{ type: TYPE, field: PATH }]

describe('one field more in a group', () => {
  it('named by its path, and the other way it is one less', async () => {
    expect(await added(BEFORE, withInner())).toEqual(FOUND)
    expect(await added(withInner(), BEFORE)).toEqual([])
  })

  it('of every kind, with a list of its own', async () => {
    for (const type of ['number', 'date', 'boolean', 'user', 'party'])
      expect(await added(BEFORE, withInner(def({ type }))), type).toEqual(FOUND)
    const list = 'list_0123456789ab'
    const own = {
      ...{ label: both('Certificate no'), module: 'sample', custom: true },
      items: [
        { id: 'option_1', label: both('One') },
        { id: 'option_2', label: both('Two') },
      ],
    }
    const after = edited(
      withInner(def({ type: 'choice', options: list })),
      ['option_lists', list],
      own,
    )
    expect(await added(BEFORE, after)).toEqual(FOUND)
  })

  it('behind those that were added before', async () => {
    const before = edited(BEFORE, [...INNER, 'field_aaaaaaaaaaaa'], def({ order: 4 }))
    expect(await added(before, withInner(def({ order: 5 }), {}, before))).toEqual(FOUND)
    for (const order of [1, 4, 6, 5.5, '5', null])
      expect(await added(before, withInner(def({ order }), {}, before)), String(order)).toEqual([])
  })

  it('that the filters of one table name for some of its items, or for none', async () => {
    const of = (...paths: readonly string[]): Part =>
      edited(withInner(), FILTERS, ['area', ...paths])
    expect(await added(BEFORE, of())).toEqual(FOUND)
    expect(await added(BEFORE, of(NAMED[1] ?? ''))).toEqual(FOUND)
    const bare = edited(BEFORE, FILTERS, undefined)
    expect(await added(bare, edited(withInner(), FILTERS, NAMED))).toEqual(FOUND)
  })

  /** K83. */
  it.each<[string, Open, boolean]>([
    ['to nobody', {}, true],
    ['to see', { reads: 'see', writes: 'see' }, true],
    ['to write', { writes: 'write' }, true],
    ['to one that is shown the group', { group_shown: 'write' }, true],
    ['to see, for one that is shown the group', { group_shown: 'see' }, true],
    ['to see, for one that only reads the group', { group_read_only: 'see' }, true],
    ['to write, for one that writes nothing', { reads: 'write' }, false],
    ['to one the group is hidden from', { group_hidden: 'see' }, false],
    ['to one that is not told of the records', { no_records: 'see' }, false],
  ])('open %s', async (_name, open, isFound) => {
    expect(await added(BEFORE, withInner(def(), open))).toEqual(isFound ? FOUND : [])
  })
})

const role = (id: string, over: Part) => (): Part => merged(withInner(), ['roles', id], over)
const filters =
  (...paths: readonly unknown[]) =>
  (): Part =>
    editedBy(withInner(), FILTERS, (all) => [...all, ...paths])
/** K84. */
const REFUSED: Readonly<Record<string, () => unknown>> = {
  'a place of its own': () => withInner(edited(def(), ['order'], undefined)),
  'nothing that says it was added': () => withInner(edited(def(), ['custom'], undefined)),
  'who writes it': () => withInner(def({ editable_by: ['boss'] })),
  'a value it begins with': () => withInner(def({ default: 'x' })),
  'an id of its own choosing': () =>
    edited(edited(withInner(), [...INNER, FIELD], undefined), [...INNER, 'certificate'], def()),
  'another beside it': () =>
    edited(withInner(), [...INNER, 'field_ba9876543210'], def({ order: 2 })),
  'one of the record itself beside it': () =>
    edited(withInner(), ['record_types', TYPE, 'fields', 'field_ba9876543210'], def()),
  'the same in another group': () =>
    edited(withInner(), ['record_types', TYPE, 'field_groups', 'worked', 'fields', FIELD], def()),
  'one of the group that goes': () => edited(withInner(), [...INNER, 'heat'], undefined),
  'another name of the group': () =>
    merged(withInner(), ['record_types', TYPE, 'field_groups', GROUP], { label: both('Other') }),
  'a group that was not there': () => {
    const group = { label: both('New'), repeat_over: 'sample_sides', fields: { [FIELD]: def() } }
    return merged(withRoles(BEFORE), ['record_types', TYPE, 'field_groups'], { [GROUP]: group })
  },
  'a group in which something is worked out': () =>
    edited(
      withRoles(BEFORE),
      ['record_types', TYPE, 'field_groups', 'worked', 'fields', FIELD],
      def(),
    ),
  'a column of a table': () =>
    editedBy(withInner(), ['views', TABLE, 'columns'], (all) => [...all, NAMED[0]]),
  'a filter twice': filters(NAMED[0]),
  'a filter by its path': filters(PATH),
  'a filter by its id': filters(FIELD),
  'a filter of an item that is none': filters(`side_3.${FIELD}`),
  'a filter by another field': filters('side_1.heat'),
  'the filters of a second table': () =>
    edited(withInner(), ['views', 'second_table', 'filters'], NAMED),
  'the filters of another type': () =>
    edited(edited(withInner(), FILTERS, ['area']), ['views', 'other_table', 'filters'], NAMED),
  'a role that names its id': role('writes', { hidden_fields: only(FIELD) }),
  'a role that names more': role('writes', { hidden_fields: only(PATH, `${GROUP}.heat`) }),
  'a role that names nothing': role('no_records', { hidden_fields: {} }),
  'a role that gets the group': role('writes', { visible_fields: only('number', GROUP) }),
  'a role of the house that only reads it': role('boss', { readonly_fields: only(PATH) }),
}

describe('not one field more in a group', () => {
  it.each(Object.entries(REFUSED))('with %s', async (_name, after) => {
    expect(await added(BEFORE, after())).toEqual([])
  })

  it('and a field by itself has no place in a group', async () => {
    const at = ['record_types', TYPE, 'fields', FIELD]
    const roles = Object.fromEntries(
      Object.entries((withRoles(BEFORE)['roles'] ?? {}) as Part).map(([id, one]) => [
        id,
        JSON.parse(JSON.stringify(one).replaceAll(PATH, FIELD)) as Part,
      ]),
    )
    const of = (field: Part): Part =>
      editedBy({ ...edited(BEFORE, at, field), roles }, ['views', TABLE, 'columns'], (all) => [
        ...all,
        FIELD,
      ])
    // one that lists the group is not shown a field beside it
    const shown = (d: Part): Part =>
      editedBy(d, ['roles', 'lists_group', 'visible_fields', TYPE], (all) => [...all, FIELD])
    expect(await added(BEFORE, shown(of(edited(def(), ['order'], undefined))))).toEqual([
      { type: TYPE, field: FIELD },
    ])
    expect(await added(BEFORE, shown(of(def())))).toEqual([])
  })
})

describe('it goes in force and is taken back', () => {
  async function firm(): Promise<Firm> {
    const at = await newFirm(app)
    await install(app, at.boss, at, BEFORE)
    return at
  }
  const change = (at: Firm): Promise<TableChanged> =>
    tableFlow(app, at.boss, at, (c) =>
      writeColumn(c, at.boss, at, { document: withInner() as unknown as Document }),
    )
  /** What the history of a record says was written. */
  async function writes(
    at: Firm,
    version: string,
    path: string,
    itemId: string | null,
  ): Promise<void> {
    const tenant = {
      ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
      definitionVersionId: version,
    } as unknown as Tenant
    const record = randomUUID()
    await insertRow(owner, 'record', {
      ...(await buildRow(owner, 'record', tenant)),
      ...{ id: record, type: TYPE },
    })
    const operation = await buildRow(owner, 'operation', tenant)
    await insertRow(owner, 'operation', operation)
    await owner.query(
      `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                  item, new_value, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, '"C-1"', $8)`,
      [at.accountId, at.projectId, operation['id'], record, TYPE, path, itemId, at.boss.id],
    )
  }

  it('unless somebody wrote into it, in any item', async () => {
    const at = await firm()
    const { outcome, rows } = await change(at)
    expect(outcome).toBe('activated')
    await writes(at, rows.versionId, `${GROUP}.heat`, 'side_2')
    await writes(at, rows.versionId, FIELD, null)
    const undo = (): Promise<TableChanged> =>
      tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true }))
    const kept = await firm()
    expect((await undo()).outcome).toBe('activated')
    expect(await currentDocument(owner, at.projectId)).toEqual(BEFORE)

    const written = await change(kept)
    await writes(kept, written.rows.versionId, PATH, 'side_2')
    const back = await tableFlow(app, kept.boss, kept, (c) =>
      writeUndo(c, kept.boss, kept, written.rows, { aboutTable: true }),
    )
    expect(back.outcome).toBe('column_in_use')
    expect(await currentDocument(owner, kept.projectId)).toEqual(withInner())
  })
})
