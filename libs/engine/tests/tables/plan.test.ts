// A column that is added to a table (decision 0031 §3 to §5): where it is written, what it does, why it is refused.
import { applyPatch } from '@qualitek/definition'
import { get, jsonEqual, keys } from '@qualitek/definition/json'
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  columnPlaces,
  compileRecords,
  isOutdated,
  MAX_COLUMNS,
  planAddColumn,
  viewDefinition,
} from '../../src/index.ts'
import type { NewColumn } from '../../src/index.ts'
import type { FixtureOp } from '@qualitek/definition/testing'
import { ENTRY, RECORDS } from '../entry-fixture.ts'
import { change, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessOf,
  added,
  COLUMN,
  expectOnlyTheField,
  FIELD,
  idsOf,
  JOINTS,
  LIST,
  OTHER_FIELD,
  OWNER,
} from './support.ts'

const at = (definition: JsonObject, ...path: string[]): unknown =>
  path.reduce<unknown>((node, key) => get(node as JsonObject, key), definition)
const refusal = (
  definition: JsonObject,
  column: Partial<NewColumn> = {},
  view = 'joints',
): unknown => {
  const asked = { ...COLUMN, ...column } as NewColumn
  const plan = planAddColumn(definition, { view, column: asked }, idsOf(FIELD), OWNER)
  return plan.ok ? 'added' : plan
}
const INSIDE = { party_kind: 'main_contractor' }
const JOINT = { joint: ['read', 'update'] }
/** With other columns: what a new row begins with names some of those of before. */
const withColumns = (columns: readonly unknown[], ...more: FixtureOp[]): JsonObject =>
  change(
    JOINTS,
    { at: ['views', 'joints', 'new_row'], remove: true },
    { at: ['views', 'joints', 'columns'], set: columns },
    ...more,
  )
const withRole = (id: string, more: object): JsonObject =>
  change(JOINTS, { at: ['roles', id], set: role({ label: named(id), records: JOINT, ...more }) })

it('the made-up table is one that can be changed', () => {
  expect(isOutdated(JOINTS)).toBe(false)
})

describe('the field', () => {
  it.each<[Partial<NewColumn>, object]>([
    [{ type: 'text' }, { type: 'text' }],
    [{ type: 'boolean' }, { type: 'boolean' }],
    [{ type: 'number' }, { type: 'number' }],
    [
      { type: 'number', unit: 'mm', decimals: 0 },
      { type: 'number', unit: 'mm', decimals: 0 },
    ],
    [{ type: 'date' }, { type: 'date' }],
    [
      { type: 'date', happened: true },
      { type: 'date', happened: true },
    ],
    [
      { type: 'choice', list: 'zones' },
      { type: 'choice', options: 'zones' },
    ],
    [{ type: 'user' }, { type: 'user' }],
    [{ type: 'party' }, { type: 'party' }],
  ])(
    '%j says what was asked, its name in every language and that it was added here',
    (asked, own) => {
      const { definition, field } = added(JOINTS, asked)
      expect(field).toBe(FIELD)
      expect(at(definition, 'record_types', 'joint', 'fields', FIELD)).toEqual({
        ...own,
        label: { tr: 'Paint', en: 'Paint' },
        custom: true,
      })
      expectOnlyTheField(JOINTS, definition)
    },
  )

  it('has options of its own, in a list that is written for it alone', () => {
    const { definition, patch, inverse } = added(JOINTS, {
      ...{ type: 'choice', label: 'Shift', options: ['Day', 'Night'] },
    })
    const twice = (name: string): object => ({ tr: name, en: name })
    expect(at(definition, 'record_types', 'joint', 'fields', FIELD)).toEqual({
      ...{ type: 'choice', options: LIST, label: twice('Shift'), custom: true },
    })
    expect(at(definition, 'option_lists', LIST)).toEqual({
      ...{ label: twice('Shift'), module: 'jobs', custom: true },
      items: [
        { id: 'option_1', label: twice('Day') },
        { id: 'option_2', label: twice('Night') },
      ],
    })
    // the other lists stay as they are, and taking the column back takes the list with it
    expect(patch.ops.map(({ path }) => path)).toContain(`/option_lists/${LIST}`)
    expect(
      change(definition, { at: ['option_lists', LIST], remove: true })['option_lists'],
    ).toEqual(JOINTS['option_lists'])
    const back = applyPatch(definition, inverse)
    expect(back.ok && jsonEqual(back.definition, JOINTS)).toBe(true)
  })

  it('is written where the definition is changed, and nowhere else', () => {
    const { patch } = added(withRole('house', { ...INSIDE, visible_fields: { joint: ['zone'] } }))
    const places = patch.ops.map(({ path }) => path).sort()
    expect(places.filter((path) => !path.startsWith('/roles/'))).toEqual([
      `/record_types/joint/fields/${FIELD}`,
      '/views/joints/columns',
      '/views/joints/filters',
    ])
    expect(places.filter((path) => path.startsWith('/roles/house'))).toHaveLength(1)
  })

  it('can be taken back: then the definition is the one of before', () => {
    // one table with filters and one without
    for (const base of [
      JOINTS,
      change(JOINTS, { at: ['views', 'joints', 'filters'], remove: true }),
    ]) {
      const { definition, inverse } = added(base)
      const back = applyPatch(definition, inverse)
      expect(back.ok && jsonEqual(back.definition, base)).toBe(true)
    }
  })

  it('has an id of the server: another one, or one that is used, is a fault of the caller', () => {
    const add = { view: 'joints', column: { ...COLUMN, label: 'More' } }
    const plan = (field: string, base = JOINTS, list = LIST): unknown =>
      planAddColumn(base, add, { field, list }, OWNER)
    for (const id of ['paint', 'field_1', 'field_0123456789AB', `${FIELD}0`, `x${FIELD}`])
      expect(() => plan(id), id).toThrow(RangeError)
    expect(() => plan(FIELD, added(JOINTS).definition)).toThrow(RangeError)
    for (const id of ['paint', 'list_1', 'list_0123456789AB', `${LIST}0`, FIELD])
      expect(() => plan(FIELD, JOINTS, id), id).toThrow(RangeError)
    const own = added(JOINTS, { type: 'choice', options: ['Day', 'Night'] }).definition
    expect(() => plan(OTHER_FIELD, own)).toThrow(RangeError)
    expect(plan(OTHER_FIELD, own, idsOf(OTHER_FIELD).list)).toMatchObject({ ok: true })
  })
})

describe('its place', () => {
  const columnsAfter = (after: string): unknown[] => {
    const { definition } = added(JOINTS, { after })
    return at(definition, 'views', 'joints', 'columns') as unknown[]
  }
  const COLUMNS = at(JOINTS, 'views', 'joints', 'columns') as unknown[]

  it.each(['firm', 'plan.zone', 'hands[1]', 'created_at', 'group:sides'])(
    'right of %s',
    (after) => {
      const place = COLUMNS.indexOf(after) + 1
      expect(columnsAfter(after)).toEqual([
        ...COLUMNS.slice(0, place),
        FIELD,
        ...COLUMNS.slice(place),
      ])
    },
  )

  it('right of a group that opens folded, which is one thing', () => {
    const folded = { group: 'sides', summary: ['heat'] }
    const base = withColumns(['firm', folded, 'zone'])
    const { definition, effect } = added(base, { after: 'group:sides' })
    expect(at(definition, 'views', 'joints', 'columns')).toEqual(['firm', folded, FIELD, 'zone'])
    expect(effect.after).toEqual(named('sides'))
  })

  it('is told by what the table itself lists, with the names people see', () => {
    const base = withColumns([
      ...['firm', 'plan.zone', 'hands[0]', 'hands[1]', 'hands[1].nick', 'group:sides:left'],
      { group: 'sides', summary: ['heat'] },
      'nobody_knows',
    ])
    const names = columnPlaces(base, 'joints')?.map(({ after, label }) => [after, label['en']])
    expect(names).toEqual([
      ['firm', 'firm en'],
      ['plan.zone', 'plan en, zone en'],
      ['hands[0]', 'hands en 1'],
      // over the table both are called as the place is
      ['hands[1]', 'hands en 2'],
      ['hands[1].nick', 'hands en 2, nick en'],
      ['group:sides:left', 'left en'],
      ['group:sides', 'sides en'],
    ])
  })

  it('is not beside what another module has added, nor beside what is not there', () => {
    const base = change(JOINTS, {
      at: ['views', 'joints', 'extensions'],
      set: [{ module: 'papers', fields: ['serial'] }],
    })
    const lean = change(base, { at: ['views', 'joints', 'columns'], set: ['firm', 'zone'] })
    expect(columnPlaces(lean, 'joints')?.map(({ after }) => after)).toEqual(['firm', 'zone'])
    for (const after of ['serial', 'grade', '', 'group:', 'constructor'])
      expect(refusal(lean, { after }), after).toEqual({
        ok: false,
        code: 'validation_failed',
        problems: [{ at: 'after', rule: 'enum' }],
      })
  })
})

describe('the table', () => {
  it.each(['nowhere', 'constructor', 'jobs_grid'])('%s: there is none', (view) => {
    expect(refusal(JOINTS, {}, view)).toEqual({ ok: false, code: 'not_found' })
    expect(columnPlaces(JOINTS, view)).toBeNull()
  })

  it.each(['form', 'none'])('edited by "%s" has no cell to type into', (edit) => {
    const base = change(JOINTS, { at: ['views', 'joints', 'edit'], set: edit })
    expect(refusal(base)).toEqual({ ok: false, code: 'not_found' })
    expect(columnPlaces(base, 'joints')).toBeNull()
  })

  it('takes a column up to 180 with every group open, and not one more', () => {
    const texts = (count: number): JsonObject => {
      const names = Array.from({ length: count }, (_, i) => `t${String(i)}`)
      return withColumns(
        // the group is one thing in the list and six columns in the table
        ['zone', 'group:sides', ...names],
        ...names.map((name) => ({
          at: ['record_types', 'joint', 'fields', name],
          set: { type: 'text', label: named(name) },
        })),
      )
    }
    const groups = 1 + 3 * 2
    expect(MAX_COLUMNS).toBe(180)
    const { definition } = added(texts(179 - groups))
    const sees = accessOf(definition, 'writer')
    // the writer of the joints is for any party: all but the new one
    expect(viewDefinition(sees, 'joints')?.view.columns).toHaveLength(179)
    expect(refusal(texts(180 - groups))).toEqual({ ok: false, code: 'table_full', limit: 180 })
    const more = { ...COLUMN, label: 'More' }
    const plan = planAddColumn(
      definition,
      { view: 'joints', column: more },
      idsOf(OTHER_FIELD),
      OWNER,
    )
    expect(plan).toMatchObject({ code: 'table_full' })
  })
})

describe('its name', () => {
  const TAKEN = { ok: false, code: 'column_name_taken', takenIn: expect.anything() as object }
  it.each([
    ['of a column', 'zone en'],
    ['of a column, with other letters and spaces', 'ZONE   en'],
    ['of a field that no table shows', 'secret en'],
    ['of a field of a group with its item', 'left en, heat en'],
    ['of a place of a link', 'hands en 1'],
    ['over a column of a linked record', 'keeper en'],
    ['of a linked record in one line', 'plan en, keeper en'],
    ['of what the program itself says', 'When the record was opened'],
  ])('%s is not free', (_what, label) => {
    const columns = at(JOINTS, 'views', 'joints', 'columns') as readonly unknown[]
    const base = withColumns([...columns, 'plan.keeper'], {
      at: ['record_types', 'joint', 'fields', 'secret'],
      set: { type: 'text', label: named('secret') },
    })
    expect(refusal(base, { label })).toEqual(TAKEN)
  })

  it('says where it is in use: in a table that shows it, or on the records alone', () => {
    const base = withColumns(['firm', 'zone'])
    const inTable = { kind: 'table', label: named('joints') }
    expect(refusal(base, { label: 'Zone EN' })).toEqual({ ...TAKEN, takenIn: inTable })
    const onRecords = { kind: 'records', label: named('joint') }
    expect(refusal(base, { label: 'remarks en' })).toEqual({ ...TAKEN, takenIn: onRecords })
  })

  it.each(['remarks en', 'left en, heat en', 'hands en 2'])(
    '%s is not free either where no table shows it',
    (label) => {
      expect(refusal(withColumns(['firm', 'zone']), { label })).toEqual(TAKEN)
    },
  )

  it('is asked in every language of the project; the letters i are one, as in a number', () => {
    const base = change(JOINTS, {
      at: ['record_types', 'joint', 'fields', 'remarks', 'label'],
      set: { tr: 'ISI', en: 'Heat' },
    })
    expect(refusal(base, { label: 'ısı' })).toEqual(TAKEN)
    expect(refusal(base, { label: 'heat' })).toEqual(TAKEN)
    expect(refusal(base, { label: 'isi' })).toEqual(TAKEN)
    expect(refusal(base, { label: 'ısıl' })).toBe('added')
  })

  it('is asked without looking at the case also where the project has one language', () => {
    for (const [language, name, label] of [
      ['tr', 'Fit-up date', 'FIT-UP DATE'],
      ['tr', 'Kaynak tarihi', 'KAYNAK TARİHİ'],
      ['en', 'Kaynak tarihi', 'KAYNAK TARİHİ'],
      ['en', 'Işıl işlem', 'IŞIL İŞLEM'],
    ] as const) {
      const base = change(
        JOINTS,
        { at: ['project', 'languages'], set: [language] },
        { at: ['record_types', 'joint', 'fields', 'remarks', 'label'], set: { [language]: name } },
      )
      expect(refusal(base, { label }), label).toEqual(TAKEN)
    }
  })

  it('is taken by the heading of a column that only a filter of the table goes by', () => {
    const base = withColumns(['firm', 'zone'], {
      at: ['views', 'joints', 'filters'],
      set: ['plan.keeper'],
    })
    expect(refusal(base, { label: 'keeper en' })).toEqual(TAKEN)
  })

  it('is free where only a field of a group or of other records is called so', () => {
    expect(refusal(JOINTS, { label: 'heat en' })).toBe('added')
    expect(refusal(JOINTS, { label: 'hand_no en' })).toBe('added')
  })

  it('is taken by one that was added before, also in another table of the records', () => {
    const { definition } = added(JOINTS)
    const second = change(definition, {
      at: ['views', 'more_joints'],
      set: { ...(at(withColumns([]), 'views', 'joints') as object), columns: ['firm', 'zone'] },
    })
    const both = change(second, { at: ['modules', 'jobs', 'menu'], set: ['joints', 'more_joints'] })
    const plan = (label: string): unknown =>
      planAddColumn(
        both,
        { view: 'more_joints', column: { ...COLUMN, label } },
        idsOf(OTHER_FIELD),
        OWNER,
      )
    expect(plan('PAINT')).toEqual(TAKEN)
    expect(plan('Primer')).toMatchObject({ ok: true })
  })
})

describe('the roles it is hidden from', () => {
  const listsOf = (definition: JsonObject, id: string): unknown => {
    const { hidden_fields, visible_fields } = at(definition, 'roles', id) as JsonObject
    return { hidden_fields, visible_fields }
  }

  it('of another company: all, and what was hidden from them before stays hidden', () => {
    const base = change(
      JOINTS,
      ...Object.entries({
        client: { party_kind: 'client', hidden_fields: { joint: ['remarks'], plan: ['zone'] } },
        names: { party_kind: 'client', visible_fields: { joint: ['zone'] } },
        names_and_hides: {
          party_kind: 'client',
          ...{ visible_fields: { joint: ['zone'] }, hidden_fields: { joint: ['remarks'] } },
        },
      }).map(([id, more]) => ({
        at: ['roles', id],
        set: role({ label: named(id), records: { ...JOINT, plan: ['read'] }, ...more }),
      })),
    )
    expect(isOutdated(base)).toBe(false)
    const { definition } = added(base)
    expect(listsOf(definition, 'client')).toEqual({
      hidden_fields: { joint: ['remarks', FIELD], plan: ['zone'] },
    })
    // Hidden by name as well: the list of what it sees may be taken away one day.
    expect(listsOf(definition, 'names')).toEqual({
      hidden_fields: { joint: [FIELD] },
      visible_fields: { joint: ['zone'] },
    })
    expect(listsOf(definition, 'names_and_hides')).toEqual({
      hidden_fields: { joint: ['remarks', FIELD] },
      visible_fields: { joint: ['zone'] },
    })
  })

  it('none of the house: one that names what it sees is given it, another is left as it is', () => {
    const base = change(
      withRole('house_names', { ...INSIDE, visible_fields: { joint: ['zone'] } }),
      { at: ['roles', 'house'], set: role({ label: named('house'), records: JOINT, ...INSIDE }) },
    )
    const { definition } = added(base)
    expect(listsOf(definition, 'house_names')).toEqual({
      visible_fields: { joint: ['zone', FIELD] },
    })
    expect(at(definition, 'roles', 'house')).toEqual(at(base, 'roles', 'house'))
  })
})

describe('what it does', () => {
  const roles = (all: readonly { readonly role: string }[]): string[] =>
    all.map(({ role: id }) => id).sort()

  it('is told of the roles that read the records, as they are afterwards', () => {
    const base = change(
      JOINTS,
      ...Object.entries({
        house: { ...INSIDE, records: JOINT },
        house_looks: { ...INSIDE, records: { joint: ['read'] } },
        house_adds: { ...INSIDE, records: { ...RECORDS, joint: ['read', 'create'] } },
        house_names: { ...INSIDE, records: JOINT, visible_fields: { joint: ['zone'] } },
        house_elsewhere: { ...INSIDE, records: { plan: ['read'] } },
        house_without_module: { ...INSIDE, modules: ['papers'], records: { joint: ['read'] } },
        firm: { party_kind: 'subcontractor', party_scope: 'own', records: { joint: ['read'] } },
        client: { party_kind: 'client', records: JOINT },
        house_narrow: { ...INSIDE, party_scope: 'own', records: { joint: ['read'] } },
        names: { party_kind: 'client', records: JOINT, visible_fields: { joint: ['zone'] } },
      }).map(([id, more]) => ({ at: ['roles', id], set: role({ label: named(id), ...more }) })),
    )
    const { effect } = added(base)
    expect(effect).toMatchObject({
      table: named('joints'),
      after: named('zone'),
      isRuleTable: false,
    })
    expect(roles(effect.sees)).toEqual(['house', 'house_adds', 'house_looks', 'house_names'])
    expect(roles(effect.writes)).toEqual(['house', 'house_adds', 'house_names'])
    const outside = ['client', 'firm', 'house_narrow', 'names']
    expect(roles(effect.hidden).filter((id) => !keys(JOINTS['roles']).includes(id))).toEqual(
      outside,
    )
    expect(effect.sees.find(({ role: id }) => id === 'house')?.label).toEqual(named('house'))
  })

  it('leaves the records as ready to be written as they were', () => {
    const [before, after] = [JOINTS, added(JOINTS).definition].map((one) => compileRecords(one))
    expect(before?.types.get('joint')?.ready).toBe(true)
    expect(after?.types.get('joint')?.ready).toBe(true)
    expect(after?.problems).toEqual(before?.problems)
  })
})

describe('a definition that is not valid', () => {
  it('was so before: it is outdated, and that can be asked by itself', () => {
    expect(isOutdated(ENTRY)).toBe(true)
    expect(refusal(ENTRY)).toEqual({ ok: false, code: 'definition_outdated' })
  })

  it('only with the column: it is rejected, with codes and places for the log', () => {
    // an item of a group called as the field would be: no name says that, and only the validator finds it
    const items = [{ id: FIELD, label: named('left') }]
    const base = change(JOINTS, { at: ['option_lists', 'ends', 'items'], set: items })
    expect(isOutdated(base)).toBe(false)
    expect(refusal(base)).toEqual({
      ok: false,
      code: 'column_rejected',
      problems: [{ code: 'group_items_collide', where: 'record_types.joint.field_groups.sides' }],
    })
  })
})
