// A column goes into the archive and comes out of it as it was (decision 0031 §9, K24), or every reason it cannot is said.
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { ArchivedField, JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { get, keys } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  MAX_COLUMNS,
  planAddColumn,
  planArchiveColumn,
  planRestoreColumn,
} from '../../src/index.ts'
import type { NotRemovable, TableRefused } from '../../src/index.ts'
import { ENTRY, withJoints } from '../entry-fixture.ts'
import { change, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { PAST_A_LINK } from './place-cases.ts'
import { MARK, withMark } from './place-parts.ts'
import {
  added,
  expectSameDefinition,
  FIELD,
  gone,
  idsOf,
  JOINTS,
  OWNER,
  returned,
  withArchived,
} from './support.ts'

const TEXT = { type: 'text' }
const at = (field: string, view = 'joints'): { view: string; field: string } => ({ view, field })
const viewOf = (definition: JsonObject, id = 'joints'): Record<string, unknown> =>
  get(definition['views'], id) as Record<string, unknown>
const archiveOf = (definition: JsonObject, type = 'joint'): Record<string, ArchivedField> =>
  get(get(definition['record_types'], type), 'archived_fields') as never

/** As the database gives a definition back: with its keys in another order. */
const shuffled = <T>(node: T): T => {
  if (Array.isArray(node)) return node.map(shuffled) as T
  if (typeof node !== 'object' || node === null) return node
  return Object.fromEntries(
    Object.entries(node)
      .map(([key, value]) => [key, shuffled(value)] as const)
      .toReversed(),
  ) as T
}
const orders = <T>(all: readonly T[]): readonly (readonly T[])[] =>
  all.length < 2
    ? [all]
    : all.flatMap((one, i) => orders(all.toSpliced(i, 1)).map((rest) => [one, ...rest]))
function refusal(plan: { readonly ok: boolean }): TableRefused | NotRemovable {
  if (plan.ok) throw new Error('it was not refused')
  return plan as TableRefused | NotRemovable
}
const placesOf = (definition: JsonObject, field: string, view = 'joints'): unknown => {
  const refused = refusal(planArchiveColumn(definition, at(field, view)))
  if (refused.code !== 'column_not_removable') throw new Error(JSON.stringify(refused))
  return refused.places
}

describe('a column that is taken away', () => {
  it('is in the archive with its places and what each role had of it, and nowhere else', () => {
    const base = change(added(JOINTS).definition, {
      at: ['roles', 'client'],
      set: role({ party_kind: 'client', records: { joint: ['read'], plan: ['read'] } }),
    })
    const plan = planArchiveColumn(base, at(FIELD))
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const { roles, ...rest } = archiveOf(plan.definition)[FIELD] as ArchivedField
    expect(rest).toEqual({
      field: { type: 'text', label: { tr: 'Paint', en: 'Paint' }, custom: true },
      places: [
        { at: ['views', 'joints', 'columns'], entry: FIELD, before: 'zone', after: 'ways' },
        { at: ['views', 'joints', 'filters'], entry: FIELD, before: 'zone' },
      ],
    })
    expect(keys(roles)).toEqual(keys(base['roles']))
    // it reads the joints; added after the column, it sees it
    expect(roles['client']).toEqual({ sees: true, listed: false, in: [] })
    // it does not read them
    expect(roles['viewer']).toEqual({ sees: false, listed: false, in: ['hidden_fields'] })
    expect(viewOf(plan.definition)['filters']).toEqual(['zone'])
    expect(JSON.stringify({ ...plan.definition, record_types: {} })).not.toContain(FIELD)
    expect(validateDefinition(plan.definition)).toEqual([])
    expect(plan.recordType).toBe('joint')
    expect(plan.effect).toMatchObject({
      ...{ kind: 'archive', label: { en: 'Paint' }, tables: [{ en: 'joints en' }] },
      ...{ places: ['filter'], skipped: 0 },
    })
    expect(plan.effect.sees.map(({ role: id }) => id)).toEqual(['client'])
    expect(plan.effect.hidden.map(({ role: id }) => id)).toEqual([
      'writer',
      'opener',
      'fixer',
      'looker',
    ])
  })

  it('comes back the same, by the patch that takes it back as well', () => {
    const base = added(JOINTS).definition
    const plan = planArchiveColumn(base, at(FIELD))
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    expect(applyPatch(plan.definition, plan.inverse)).toMatchObject({ ok: true, definition: base })
    expectSameDefinition(returned(shuffled(plan.definition), FIELD), base)
    const back = planRestoreColumn(plan.definition, at(FIELD))
    if (!back.ok) throw new Error(JSON.stringify(back))
    expectSameDefinition(back.definition, base)
    expect(archiveOf(back.definition)).toBeUndefined()
    expect(accessDiff(base, back.definition)).toEqual([])
    const { kind, ...effect } = back.effect
    expect(kind).toBe('restore')
    expect(plan.effect).toEqual({ kind: 'archive', ...effect })
    expect(applyPatch(back.definition, back.inverse)).toMatchObject({ definition: plan.definition })
  })

  it('leaves the archive to the others in it', () => {
    const two = gone(gone(JOINTS, 'span'), 'made_on')
    expect(keys(archiveOf(two) as never)).toEqual(['span', 'made_on'])
    expect(keys(archiveOf(returned(two, 'span')) as never)).toEqual(['made_on'])
  })
})

describe('three columns side by side, in whatever order they go and come back', () => {
  const COLUMNS = ['size', 'span', 'made_on', 'remarks', 'boss', 'photo', 'joint_no']
  const NEEDED = ['joint_no']
  const three = ['one', 'two', 'three']
  const fields = three.map((id): FixtureOp => ({
    at: ['record_types', 'joint', 'fields', id],
    set: { ...TEXT, label: named(id) },
  }))
  const base = (index: number): JsonObject =>
    change(
      withJoints({ columns: COLUMNS.toSpliced(index, 0, ...three), new_row: { carry: ['size'] } }),
      ...fields,
      ...['own_writer', 'helper'].map((id) => ({ at: ['roles', id], remove: true })),
    )
  /** Every order in which the rest of `left` can go through `step`, from the same beginning. */
  function every(
    from: JsonObject,
    left: readonly string[],
    step: (definition: JsonObject, field: string) => JsonObject,
    end: (definition: JsonObject) => void,
  ): void {
    if (left.length === 0) end(from)
    for (const one of left)
      every(
        step(from, one),
        left.filter((other) => other !== one),
        step,
        end,
      )
  }

  it.each([
    ['at the beginning', 0],
    ['in the middle', 3],
    ['at the end', COLUMNS.length],
  ])('%s', (_name, index) => {
    const definition = base(index)
    expect(validateDefinition(definition)).toEqual([])
    expect(COLUMNS).toEqual(expect.arrayContaining(NEEDED))
    let count = 0
    every(definition, three, gone, (without) => {
      expect(viewOf(without)['columns']).toEqual(COLUMNS)
      every(shuffled(without), three, returned, (back) => {
        expectSameDefinition(back, definition)
        count += 1
      })
    })
    expect(count).toBe(orders(three).length ** 2)
  })
})

describe('what another module adds to a table', () => {
  const site = (id: string): FixtureOp => ({
    at: ['record_types', 'joint', 'fields', id],
    set: { ...TEXT, label: named(id), module: 'site' },
  })
  const extended = (...extensions: object[]): JsonObject =>
    change(JOINTS, site('one'), site('two'), {
      at: ['views', 'joints', 'extensions'],
      set: extensions,
    })
  const BOTH = { module: 'site', fields: ['one', 'two'], filters: ['two'] }

  it('goes with its last field, and comes back with whichever comes first', () => {
    const base = extended(BOTH)
    for (const going of orders(['one', 'two']))
      for (const coming of orders(['one', 'two'])) {
        const without = going.reduce((d, field) => gone(d, field), base)
        expect(viewOf(without)['extensions']).toEqual([])
        const [first = '', second = ''] = coming
        const half = returned(shuffled(without), first)
        const alone = { module: 'site', fields: [first] }
        expect(viewOf(half)['extensions']).toEqual([
          first === 'two' ? { ...alone, filters: ['two'] } : alone,
        ])
        expectSameDefinition(returned(half, second), base)
        // it went with the first and goes with the second: both say where it was
        expectSameDefinition(
          [second, first].reduce((d, f) => returned(d, f), gone(half, first)),
          base,
        )
      }
  })

  it('stands among the others where it stood', () => {
    const shared = { module: 'papers', label: named('shared'), ...TEXT }
    const base = change(
      extended({ module: 'site', fields: ['one'] }, { module: 'papers', fields: ['three'] }),
      { at: ['record_types', 'joint', 'fields', 'three'], set: shared },
    )
    expect(validateDefinition(base)).toEqual([])
    for (const going of orders(['one', 'three']))
      for (const coming of orders(['one', 'three'])) {
        const without = going.reduce((d, field) => gone(d, field), base)
        expectSameDefinition(
          coming.reduce((d, field) => returned(d, field), without),
          base,
        )
      }
  })

  it('stands where it stood also when it went twice, with each of its fields', () => {
    const modules = ['m1', 'm2', 'm3', 'm4', 'm5']
    const fields = modules.flatMap((module) => ['a', 'b'].map((one) => [module, module + one]))
    const all = Object.keys(JOINTS['roles'] as object)
    const base = change(
      JOINTS,
      ...modules.map((module, i) => ({
        at: ['modules', module],
        set: { label: named(module), package: 'base', order: 10 + i, requires: ['jobs'], menu: [] },
      })),
      ...all.map((id) => ({
        at: ['roles', id, 'modules'],
        set: [...(get(get(JOINTS['roles'], id), 'modules') as string[]), ...modules],
      })),
      ...fields.map(([module = '', id = '']) => ({
        at: ['record_types', 'joint', 'fields', id],
        set: { ...TEXT, module, label: named(id) },
      })),
      {
        at: ['views', 'joints', 'extensions'],
        set: modules.map((module) => ({ module, fields: [`${module}a`, `${module}b`] })),
      },
    )
    expect(validateDefinition(base)).toEqual([])
    const steps = '-m3a -m3b +m3a -m3a -m4b -m4a -m5a -m5b +m3a +m4a +m5a +m3b +m4b +m5b'.split(' ')
    const end = steps.reduce(
      (d, step) => (step.startsWith('+') ? returned : gone)(d, step.slice(1)),
      base,
    )
    expectSameDefinition(end, base)
  })

  it('keeps the column when the filter of another would go with it', () => {
    const base = extended({ module: 'site', fields: ['one'], filters: ['one', 'two'] })
    const place = { kind: 'screen', where: 'views.joints.extensions[0]' }
    expect(placesOf(base, 'one')).toEqual([place])
  })

  it('keeps the column when the module is there twice: the archive could not say which of them it was', () => {
    const base = extended({ module: 'site', fields: ['one'] }, { module: 'site', fields: ['two'] })
    expect(validateDefinition(base)).toEqual([])
    expect(placesOf(base, 'one')).toEqual([{ kind: 'screen', where: 'views.joints.extensions[0]' }])
    expect(placesOf(base, 'two')).toEqual([{ kind: 'screen', where: 'views.joints.extensions[1]' }])
  })

  it('does not come back to a module that is there twice by now', () => {
    const without = gone(extended({ module: 'site', fields: ['one', 'two'] }), 'one')
    const twice = change(without, {
      at: ['views', 'joints', 'extensions'],
      set: [
        { module: 'site', fields: ['two'] },
        { module: 'site', fields: ['two'] },
      ],
    })
    const plan = planRestoreColumn(twice, at('one'))
    expect(plan).toMatchObject({ ok: true, effect: { skipped: 1, tables: [] } })
  })
})

describe('a column that cannot go', () => {
  const kept = (field: object, ...ops: FixtureOp[]): unknown =>
    placesOf(withMark(field, ...ops), MARK)
  const itself = `record_types.joint.fields.${MARK}`

  it('says what it is', () => {
    expect(kept({ type: 'link', to: 'hand' })).toEqual([{ kind: 'link', where: itself }])
    expect(kept({ ...TEXT, required: true })).toEqual([{ kind: 'required', where: itself }])
    const rule = [{ kind: 'rule', where: itself }]
    const columns = { point: { ...TEXT, label: named('point') } }
    expect(kept({ type: 'table', rows: 'free', columns })).toEqual(rule)
    expect(kept({ ...TEXT, editable_by: ['writer'] })).toEqual(rule)
    expect(kept({ type: 'user', roles: ['writer'] })).toEqual(rule)
    expect(placesOf(JOINTS, 'firm')).toContainEqual({
      ...{ kind: 'identity', where: 'record_types.joint.party_field' },
    })
  })

  it('says all of it at once, and which part of a place it is', () => {
    const set = { field: MARK, is_not: null }
    const jobs = { module: 'jobs', label: named('made up') }
    const definition = withMark(
      { ...TEXT, required: true },
      { at: ['record_types', 'joint', 'key'], set: ['plan', 'piece', 'joint_no', MARK] },
      { at: ['views', 'joints', 'new_row', 'carry'], set: ['zone', MARK] },
      {
        at: ['views', 'joints', 'saved_filters'],
        set: [{ label: named('some'), where: { all: [set, set] } }],
      },
      {
        at: ['views', 'form'],
        set: {
          ...{ ...jobs, type: 'form', record_type: 'joint' },
          sections: [
            { label: named('a'), fields: ['size'] },
            { label: named('b'), fields: [MARK] },
          ],
        },
      },
      { at: ['metrics', 'made'], set: { ...jobs, record_type: 'joint', count: set } },
      {
        at: ['templates', 'made'],
        set: {
          ...{ ...jobs, file: 'x.docx', scope: 'record', record_type: 'joint', where: set },
          output: ['docx'],
        },
      },
    )
    expect(validateDefinition(definition)).toEqual([])
    const filter = 'views.joints.saved_filters[0].all'
    const places = placesOf(definition, MARK) as readonly { readonly where: string }[]
    const byPlace = (a: { where: string }, b: { where: string }): number =>
      a.where < b.where ? -1 : 1
    expect(places.toSorted(byPlace)).toEqual([
      { kind: 'metric', where: 'metrics.made.count.field' },
      { kind: 'required', where: itself },
      { kind: 'identity', where: 'record_types.joint.key' },
      { kind: 'report', where: 'templates.made.where.field' },
      { kind: 'screen', where: 'views.form.sections[1]', part: 'section' },
      { kind: 'screen', where: 'views.joints.new_row.carry[1]', part: 'new_row' },
      { kind: 'screen', where: `${filter}[0].field` },
      { kind: 'screen', where: `${filter}[1].field` },
    ])
  })

  it('because one in the archive is worked out from it', () => {
    const formula = { op: 'mul', args: [MARK, 2] }
    const definition = withMark(
      { type: 'number' },
      {
        at: ['record_types', 'joint', 'fields', 'twice'],
        set: { type: 'computed', formula, label: named('twice') },
      },
      { at: ['views', 'joints', 'columns'], set: ['joint_no', MARK, 'twice', 'zone'] },
    )
    expect(placesOf(definition, MARK)).toEqual([
      { kind: 'rule', where: 'record_types.joint.fields.twice.formula' },
    ])
    expect(placesOf(gone(definition, 'twice'), MARK)).toEqual([
      ...[{ kind: 'rule', where: 'record_types.joint.archived_fields.twice.formula' }].map(
        (one) => ({
          ...{ ...one, part: 'archived' },
        }),
      ),
    ])
  })

  it('because a list would be without a column', () => {
    const jobs = { module: 'jobs', label: named('made up') }
    const alone = withMark(
      TEXT,
      { at: ['views', 'joints', 'columns'], set: [MARK] },
      {
        at: ['views', 'joints', 'new_row'],
        remove: true,
      },
    )
    expect(placesOf(alone, MARK)).toEqual([{ kind: 'screen', where: 'views.joints.columns' }])
    const imported = withMark(TEXT, {
      at: ['imports', 'made'],
      set: { ...jobs, record_type: 'joint', mode: 'insert', columns: { Mark: MARK } },
    })
    expect(placesOf(imported, MARK)).toEqual([
      { kind: 'screen', where: "imports.made.columns['Mark']" },
    ])
    const beyond = withMark(TEXT, ...PAST_A_LINK, {
      at: ['views', 'made', 'columns'],
      set: [`of.${MARK}`],
    })
    expect(placesOf(beyond, MARK)).toEqual([{ kind: 'screen', where: 'views.made.columns' }])
  })

  it('is not kept by a field of the same id in other records', () => {
    const hand: FixtureOp[] = [
      { at: ['record_types', 'hand', 'fields', MARK], set: { ...TEXT, label: named('Mark') } },
      { at: ['record_types', 'hand', 'describe'], set: [MARK] },
      { at: ['views', 'joints', 'columns'], set: ['joint_no', 'zone', MARK, `hands[0].${MARK}`] },
    ]
    const definition = withMark(TEXT, ...hand)
    const without = gone(definition, MARK)
    expect(viewOf(without)['columns']).toEqual(['joint_no', 'zone', `hands[0].${MARK}`])
    expectSameDefinition(returned(without, MARK), definition)
  })

  it('is not one of the table, or there is no such table', () => {
    const field = { code: 'validation_failed', problems: [{ at: 'field', rule: 'enum' }] }
    for (const other of ['cost', 'plan.zone', 'hands[0]', 'group:sides', 'created_at', FIELD]) {
      expect(planArchiveColumn(JOINTS, at(other))).toMatchObject(field)
      expect(planRestoreColumn(JOINTS, at(other))).toMatchObject(field)
    }
    expect(planRestoreColumn(gone(JOINTS, 'span'), at('toString'))).toMatchObject(field)
    for (const plan of [planArchiveColumn, planRestoreColumn])
      expect(plan(JOINTS, at('span', 'nowhere'))).toMatchObject({ code: 'not_found' })
  })

  it('in a project whose definition is not valid by the rules of today', () => {
    // two roles have rights the validator refuses now
    expect(validateDefinition(ENTRY)).not.toEqual([])
    expect(planArchiveColumn(ENTRY, at('span'))).toMatchObject({ code: 'definition_outdated' })
    const archived = { field: { ...TEXT, label: named('x') }, places: [], roles: {} }
    const with_ = withArchived(ENTRY, 'joint', FIELD, archived as unknown as ArchivedField)
    expect(planRestoreColumn(with_, at(FIELD))).toMatchObject({ code: 'definition_outdated' })
  })
})

describe('a column that comes back', () => {
  const PAINT = added(JOINTS).definition

  it('needs another name when its own is in use, and is given it in every language', () => {
    const without = gone(PAINT, FIELD)
    const other = added(without, { field: 'field_00000000000a', label: 'PAINT' }).definition
    expect(planRestoreColumn(other, at(FIELD))).toMatchObject({
      ...{ code: 'column_name_taken', takenIn: { kind: 'table', label: { en: 'joints en' } } },
    })
    expect(planRestoreColumn(other, { ...at(FIELD), label: 'Zone en' })).toMatchObject({
      code: 'column_name_taken',
    })
    const plan = planRestoreColumn(other, { ...at(FIELD), label: 'Varnish' })
    expect(plan).toMatchObject({ ok: true, effect: { label: { tr: 'Varnish', en: 'Varnish' } } })
    const columns = viewOf((plan as unknown as { definition: JsonObject }).definition)['columns']
    expect(columns).toEqual(
      expect.arrayContaining(['zone', FIELD, 'field_00000000000a']) as unknown,
    )
  })

  it('needs another name also when it is taken in a table that shows it past a link', () => {
    const definition = withMark(TEXT, ...PAST_A_LINK)
    const without = change(gone(definition, MARK), {
      at: ['record_types', 'tag', 'fields', 'own'],
      set: { ...TEXT, label: { tr: 'Mark tr', en: 'Mark en' } },
    })
    expect(planRestoreColumn(without, at(MARK))).toMatchObject({
      ...{ code: 'column_name_taken', takenIn: { kind: 'records', label: { en: 'made up en' } } },
    })
  })

  it('is not put into a table that is full', () => {
    const many = (size: number): JsonObject => {
      const ids = Array.from({ length: size }, (_, i) => `filler_${String(i)}`)
      const without = gone(PAINT, FIELD)
      const fields = get(get(without['record_types'], 'joint'), 'fields') as JsonObject
      return change(
        without,
        {
          at: ['record_types', 'joint', 'fields'],
          set: {
            ...fields,
            ...Object.fromEntries(ids.map((id) => [id, { ...TEXT, label: named(id) }])),
          },
        },
        { at: ['views', 'joints', 'columns'], set: ['zone', 'joint_no', ...ids] },
      )
    }
    expect(planRestoreColumn(many(MAX_COLUMNS - 3), at(FIELD)).ok).toBe(true)
    expect(planRestoreColumn(many(MAX_COLUMNS - 2), at(FIELD))).toMatchObject({
      ...{ code: 'table_full', limit: MAX_COLUMNS },
    })
  })

  it('is put beside a table that has been too full for long, when it is no column of that one', () => {
    const ids = Array.from({ length: MAX_COLUMNS + 5 }, (_, i) => `filler_${String(i)}`)
    const without = gone(PAINT, FIELD)
    const fields = get(get(without['record_types'], 'plan'), 'fields') as JsonObject
    const more = ids.map((id) => [id, { ...TEXT, label: named(id) }])
    const other = { type: 'grid', module: 'papers', record_type: 'plan', edit: 'inline' }
    const full = change(
      without,
      {
        at: ['record_types', 'plan', 'fields'],
        set: { ...fields, ...Object.fromEntries(more) },
      },
      { at: ['views', 'plans'], set: { ...other, label: named('plans'), columns: ids } },
      { at: ['modules', 'papers', 'menu'], set: ['plans'] },
    )
    expect(planRestoreColumn(full, at(FIELD)).ok).toBe(true)
  })

  it('leaves out the places that are not there any more, and says how many', () => {
    const jobs = { module: 'jobs', label: named('made up') }
    const form = { ...jobs, type: 'form', record_type: 'joint' }
    const file = { ...jobs, record_type: 'joint', mode: 'insert' }
    const without = gone(
      withMark(
        TEXT,
        { at: ['views', 'one'], set: { ...form, sections: [{ fields: ['size', MARK] }] } },
        {
          at: ['views', 'two'],
          set: { ...form, sections: [{ fields: ['size'] }, { fields: ['zone', MARK] }] },
        },
        { at: ['imports', 'one'], set: { ...file, columns: { No: 'joint_no', Mark: MARK } } },
        { at: ['imports', 'two'], set: { ...file, columns: { No: 'joint_no', Mark: MARK } } },
      ),
      MARK,
    )
    const later = change(
      without,
      { at: ['views', 'one'], remove: true },
      { at: ['views', 'two', 'sections'], set: [{ fields: ['size'] }] },
      { at: ['imports', 'one'], remove: true },
      { at: ['imports', 'two', 'columns', 'Mark'], set: 'remarks' },
    )
    const plan = planRestoreColumn(later, at(MARK))
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    expect(plan.effect).toMatchObject({ skipped: 4, places: [], tables: [{ en: 'joints en' }] })
    expect(get(plan.definition['imports'], 'two')).toMatchObject({
      columns: { No: 'joint_no', Mark: 'remarks' },
    })
    // one that does not say under which heading is no place
    const headless = withArchived(JOINTS, 'joint', FIELD, {
      field: { ...TEXT, label: named('x') },
      places: [{ at: ['imports', 'two', 'columns'], entry: FIELD }],
      roles: {},
    } as unknown as ArchivedField)
    const two = change(headless, {
      at: ['imports', 'two'],
      set: { ...file, columns: { No: 'joint_no' } },
    })
    expect(planRestoreColumn(two, at(FIELD))).toMatchObject({ effect: { skipped: 1 } })
  })

  it('leaves out what was added by a module that is gone', () => {
    const base = withMark({ ...TEXT, module: 'site' })
    const without = gone(base, MARK)
    const archived = archiveOf(without)[MARK] as ArchivedField
    const places = archived.places.map((one) => ({
      ...one,
      at: one.at.map((part) => (part === 'site' ? 'gone' : part)),
      entry: one.entry === 'site' ? 'gone' : one.entry,
    }))
    const field = { ...TEXT, label: named('Mark') }
    const other = { ...archived, places, field } as unknown as ArchivedField
    const plan = planRestoreColumn(withArchived(without, 'joint', MARK, other), at(MARK))
    expect(plan).toMatchObject({ ok: true, effect: { skipped: 1, tables: [] } })
  })

  it('is refused when its records could not be written, but not for an option that is no longer offered', () => {
    const archived = (field: object): JsonObject =>
      withArchived(JOINTS, 'joint', FIELD, {
        ...{ field: { label: named('x'), ...field }, places: [], roles: {} },
      } as unknown as ArchivedField)
    const broken = archived({ type: 'number', max: 3, default: 5 })
    expect(validateDefinition(broken)).toEqual([])
    expect(planRestoreColumn(broken, at(FIELD))).toEqual({
      ...{ ok: false, code: 'column_rejected' },
      problems: [{ code: 'default', where: `record_types.joint.${FIELD}` }],
    })
    const closed = change(archived({ type: 'choice', options: 'zones', default: 'north' }), {
      at: ['option_lists', 'zones', 'items', 0, 'active'],
      set: false,
    })
    expect(planRestoreColumn(closed, at(FIELD)).ok).toBe(true)
  })

  it('has an id no added column may take', () => {
    const column = { type: 'text', label: 'Other', after: 'zone' } as const
    const away = gone(PAINT, FIELD)
    const add = { view: 'joints', column }
    expect(() => planAddColumn(away, add, idsOf(FIELD), OWNER)).toThrow(RangeError)
  })
})
