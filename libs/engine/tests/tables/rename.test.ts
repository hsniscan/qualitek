// Another name for a column (decision 0031, "6b-2'nin tarifi", Adım 2; K18): which columns have one of their own, that the
// label alone changes, and which name is taken.
import { applyPatch } from '@qualitek/definition'
import { get, jsonEqual } from '@qualitek/definition/json'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { describe, expect, it } from 'vitest'
import {
  columnFacts,
  compileAccess,
  designColumns,
  parseColumnName,
  planRenameColumn,
} from '../../src/index.ts'
import type { RenamePlan } from '../../src/index.ts'
import { ownColumns } from '../../src/tables/own-columns.ts'
import { JOINT_VIEW, RECORDS } from '../entry-fixture.ts'
import { change, readRealDefinition, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { added, FIELD, JOINTS } from './support.ts'

const both = (name: string): object => ({ tr: name, en: name })
const labelAt = (type: string, field: string): string[] => [
  ...['record_types', type, 'fields', field, 'label'],
]
/** With a table of the plans, whose `zone` and `keeper` the joints show past their link. */
const PLANS: JsonObject = change(
  JOINTS,
  {
    at: ['views', 'plans'],
    set: {
      ...{ type: 'grid', module: 'papers', label: named('plans'), record_type: 'plan' },
      ...{ columns: ['plan_no', 'zone', 'keeper'], edit: 'inline' },
    },
  },
  { at: ['modules', 'papers', 'menu'], set: ['plans'] },
)
const withColumns = (columns: readonly unknown[], ...more: FixtureOp[]): JsonObject =>
  change(
    PLANS,
    { at: ['views', 'joints', 'new_row'], remove: true },
    { at: ['views', 'joints', 'columns'], set: columns },
    ...more,
  )

function renamed(
  definition: JsonObject,
  field: string,
  label: string,
  view = 'joints',
): RenamePlan {
  const plan = planRenameColumn(definition, { view, field, label })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan
}
/** 'renamed', or the code and, of a request that is none, what is wrong with it. */
function answer(definition: JsonObject, field: string, label: string, view = 'joints'): string {
  const plan = planRenameColumn(definition, { view, field, label })
  if (plan.ok) return 'renamed'
  if (plan.code !== 'validation_failed') return plan.code
  return plan.problems.map(({ at, rule }) => `${at}: ${rule}`).join()
}

describe('the new name', () => {
  it.each([
    ['of a package', JOINTS, 'zone'],
    ['a part of the number', JOINTS, 'joint_no'],
    ['a link', JOINTS, 'plan'],
    ['one the program works out', JOINTS, 'volume'],
    ['added in the project', added(JOINTS).definition, FIELD],
  ])('%s: nothing but the label is another one, and it can be taken back', (_what, base, field) => {
    const plan = renamed(base, field, 'Coating')
    const path = labelAt('joint', field)
    expect(plan.definition).toEqual(change(base, { at: path, set: both('Coating') }))
    expect(plan.patch.ops.every(({ path: at }) => at.startsWith(`/${path.join('/')}`))).toBe(true)
    expect(plan.recordType).toBe('joint')
    expect(plan.effect).toMatchObject({
      ...{ kind: 'rename', label: both('Coating') },
      was: path.reduce<unknown>((node, key) => get(node as JsonObject, key), base),
    })
    const back = applyPatch(plan.definition, plan.inverse)
    expect(back.ok && jsonEqual(back.definition, base)).toBe(true)
  })

  it('is told of every table in which something is called otherwise, and of no other', () => {
    expect(renamed(PLANS, 'size', 'Width').effect.tables).toEqual([named('joints')])
    // past the link the joints show it too
    expect(renamed(PLANS, 'zone', 'Part', 'plans').effect.tables.toSorted()).toEqual(
      [named('joints'), named('plans')].toSorted(),
    )
    expect(renamed(PLANS, 'keeper', 'Owner', 'plans').effect.tables).toEqual([named('plans')])
  })

  it('is read as that of a new column', () => {
    expect(parseColumnName('  Coating system ')).toEqual({ ok: true, label: 'Coating system' })
    const wrong = (rule: string): object => ({
      ...{ ok: false, code: 'validation_failed', problems: [{ at: 'label', rule }] },
    })
    for (const [name, rule] of [
      ['  ', 'minLength'],
      ['x'.repeat(61), 'maxLength'],
      ['a\nb', 'pattern'],
      ['\u2800', 'pattern'],
      [7, 'type'],
      [null, 'type'],
      [{ tr: 'x' }, 'type'],
    ] as const)
      expect(parseColumnName(name), JSON.stringify(name)).toEqual(wrong(rule))
  })
})

describe('a name that is taken', () => {
  it('is not its own, however it is written', () => {
    for (const label of ['SIZE EN', 'Size  en', ' size en', 'sıze TR'])
      expect(answer(JOINTS, 'size', label), label).toBe('renamed')
    const painted = added(JOINTS).definition
    expect(answer(painted, FIELD, 'PAINT')).toBe('renamed')
    // the table shows it twice, once past a link to records of its own type
    const twice = withColumns(
      ['joint_no', 'zone', 'mate.zone'],
      { at: ['record_types', 'joint', 'fields', 'mate'], set: linkTo('joint', 'mate') },
      { at: ['record_types', 'plan', 'fields', 'zone', 'label'], set: named('part') },
    )
    expect(answer(twice, 'zone', 'ZONE EN')).toBe('renamed')
  })

  it('is that of another field, of a place, of a group with its item, however it is written', () => {
    for (const label of [
      'size en',
      ' SIZE  EN ',
      'Made_On en',
      'grade en',
      'hands en 1',
      'left en, heat en',
    ])
      expect(answer(JOINTS, 'zone', label), label).toBe('column_name_taken')
  })

  it('is asked of the tables that show the field past a link', () => {
    expect(answer(PLANS, 'zone', 'size en', 'plans')).toBe('column_name_taken')
    // the joints do not show this one
    expect(answer(PLANS, 'keeper', 'size en', 'plans')).toBe('renamed')
    // and there it stands under its own name as well, which does not count
    const base = change(PLANS, { at: labelAt('plan', 'zone'), set: named('part') })
    expect(answer(base, 'zone', 'PART EN', 'plans')).toBe('renamed')
    expect(answer(base, 'zone', 'zone en', 'plans')).toBe('column_name_taken')
    // nor can one of the joints take the heading of a column past a link
    expect(answer(base, 'size', 'Part en')).toBe('column_name_taken')
  })

  it('is told with the table it is in use in, near before far', () => {
    const taken = (base: JsonObject, field: string, label: string, view: string): unknown => {
      const plan = planRenameColumn(base, { view, field, label })
      return plan.ok || plan.code !== 'column_name_taken' ? plan : plan.takenIn
    }
    const inTable = (name: string): object => ({ kind: 'table', label: named(name) })
    expect(taken(PLANS, 'zone', 'size en', 'joints')).toEqual(inTable('joints'))
    expect(taken(PLANS, 'zone', 'plan_no en', 'plans')).toEqual(inTable('plans'))
    // the plans have no such column: the joints do, which show this one past the link
    expect(taken(PLANS, 'zone', 'size en', 'plans')).toEqual(inTable('joints'))
    // a field no table shows
    expect(taken(PLANS, 'zone', 'grade en', 'joints')).toEqual({
      ...{ kind: 'records', label: named('joint') },
    })
    // two tables of joints before and after it in the menu, of which one shows both
    const more = (columns: readonly string[], label: string): object => ({
      ...{ type: 'grid', module: 'jobs', label: named(label), record_type: 'joint', columns },
    })
    const three = change(
      PLANS,
      { at: ['views', 'first'], set: more(['joint_no', 'size'], 'first') },
      { at: ['views', 'last'], set: more(['joint_no', 'size'], 'last') },
      { at: ['modules', 'jobs', 'menu'], set: ['first', 'joints', 'last'] },
    )
    expect(taken(three, 'zone', 'size en', 'plans')).toEqual(inTable('joints'))
    expect(taken(three, 'zone', 'size en', 'joints')).toEqual(inTable('joints'))
  })

  it('not where the column goes by the name of a place', () => {
    const base = change(
      PLANS,
      {
        at: ['views', 'crew'],
        set: {
          ...{ type: 'grid', module: 'jobs', label: named('crew'), record_type: 'hand' },
          ...{ columns: ['hand_no', 'nick'], edit: 'inline' },
        },
      },
      { at: ['modules', 'jobs', 'menu'], set: ['joints', 'crew'] },
    )
    expect(JOINT_VIEW.columns).toContain('hands[1].nick')
    expect(answer(base, 'nick', 'size en', 'crew')).toBe('renamed')
  })

  it('its own places count only where they are columns of their own', () => {
    const only = withColumns(['joint_no', 'hands'])
    expect(answer(only, 'hands', 'hands en 1')).toBe('renamed')
    const beside = withColumns(['joint_no', 'hands', 'hands[0]', 'hands[1]'])
    expect(answer(beside, 'hands', 'hands en 1')).toBe('column_name_taken')
  })
})

function linkTo(to: string, label: string): object {
  return { type: 'link', label: named(label), to }
}

describe('what is refused', () => {
  it('a name that is no other, in the languages of the project', () => {
    const base = change(JOINTS, { at: labelAt('joint', 'zone'), set: both('Zone') })
    expect(answer(base, 'zone', 'Zone')).toBe('label: same')
    expect(answer(base, 'zone', 'zone')).toBe('renamed')
    // in one of the languages it is another one
    const two = change(JOINTS, { at: labelAt('joint', 'zone'), set: { tr: 'Bölge', en: 'Zone' } })
    expect(answer(two, 'zone', 'Zone')).toBe('renamed')
    const other = change(JOINTS, { at: labelAt('joint', 'zone'), set: { tr: 'Zone', en: 'Area' } })
    expect(answer(other, 'zone', 'Zone')).toBe('renamed')
  })

  it('a table that is none, or into whose cells nothing is typed', () => {
    expect(answer(JOINTS, 'zone', 'Part', 'nowhere')).toBe('not_found')
    const read = change(JOINTS, { at: ['views', 'joints', 'edit'], set: 'none' })
    expect(answer(read, 'zone', 'Part')).toBe('not_found')
  })

  it.each([
    'plan.zone',
    'hands[0]',
    'hands[1].nick',
    'created_at',
    'group:sides',
    'left.heat',
    // a field of the joints that is no column
    'grade',
    'constructor',
    '',
  ])('a column that has no name of its own here: %j', (field) => {
    expect(answer(JOINTS, field, 'Part')).toBe('field: enum')
    expect(columnFacts(JOINTS, { view: 'joints', field })).toMatchObject({
      problems: [{ at: 'field', rule: 'enum' }],
    })
  })

  it('a definition that does not pass the rules of today', () => {
    const old = change(JOINTS, { at: ['views', 'joints', 'filters'], set: ['no_such_field'] })
    expect(answer(old, 'zone', 'Part')).toBe('definition_outdated')
  })
})

describe('the list of the columns', () => {
  it('names each as the table writes it, from the left, and says which has a name of its own', () => {
    const base = change(
      added(withColumns(['plan', 'plan.zone', 'joint_no', 'zone', 'hands[1]', 'hands[1].nick']))
        .definition,
      {
        at: ['views', 'joints', 'extensions'],
        set: [{ module: 'papers', fields: ['size', 'plan.keeper', 'zone'] }],
      },
      { at: ['views', 'plans', 'columns'], set: ['plan_no', 'zone'] },
    )
    expect(designColumns(base, 'joints', compileAccess(base))).toEqual([
      { field: 'plan', place: 'plan', label: named('plan'), isKey: true },
      {
        field: null,
        place: 'plan.zone',
        label: expect.anything() as object,
        why: 'linked',
        of: named('plans'),
      },
      { field: 'joint_no', place: 'joint_no', label: named('joint_no'), isKey: true },
      { field: 'zone', place: 'zone', label: named('zone') },
      { field: FIELD, place: FIELD, label: both('Paint'), isCustom: true },
      {
        ...{ field: null, place: 'hands[1]', label: expect.anything() as object, why: 'repeated' },
        places: 'hands',
      },
      // the heading is the name of the place, which changes from the column of the place alone
      { field: null, place: 'hands[1].nick', label: expect.anything() as object, why: 'linked' },
      { field: 'size', place: 'size', label: named('size') },
      // no table of the plans has it as a column: its name changes nowhere
      { field: null, place: 'plan.keeper', label: expect.anything() as object, why: 'linked' },
    ])
  })

  it('a column of a linked record is renamed in the first table of the menu that has it, and in none outside of it', () => {
    const base = withColumns(['plan', 'plan.zone', 'joint_no'])
    const other = { ...(get(get(base, 'views'), 'plans') as object), label: named('more_plans') }
    const whereIn = (menu: readonly string[]): unknown => {
      const now = change(
        base,
        { at: ['views', 'more_plans'], set: other },
        { at: ['modules', 'papers', 'menu'], set: menu },
      )
      const at = designColumns(now, 'joints', compileAccess(now))
      return at?.find(({ place }) => place === 'plan.zone')?.of ?? null
    }
    expect(whereIn(['plans', 'more_plans'])).toEqual(named('plans'))
    expect(whereIn(['more_plans', 'plans'])).toEqual(named('more_plans'))
    expect(whereIn(['more_plans'])).toEqual(named('more_plans'))
    expect(whereIn([])).toBeNull()
  })

  it('a group is one of them; what is not there is none', () => {
    const base = withColumns(['joint_no', 'group:sides', 'gone', 'created_at'])
    const places = designColumns(base, 'joints', compileAccess(base))
    expect(places?.map(({ field, place, why }) => [field, place, why])).toEqual([
      ['joint_no', 'joint_no', undefined],
      [null, 'group:sides', 'heading'],
      [null, 'created_at', 'program'],
    ])
    expect(places?.flatMap(({ group }) => group ?? [])).toEqual([{ id: 'sides', isOpen: true }])
    expect(designColumns(base, 'nowhere', compileAccess(base))).toBeNull()
  })
})

it('what the page says of a column', () => {
  const base = change(JOINTS, {
    at: ['roles', 'blind'],
    set: role({ label: named('blind'), records: RECORDS, hidden_fields: { joint: ['size'] } }),
  })
  const facts = columnFacts(base, { view: 'joints', field: 'size' })
  expect(facts).toMatchObject({
    ...{ recordType: 'joint', label: named('size'), type: 'number', unit: 'in', isCustom: false },
  })
  const seers = (field: string): readonly string[] => {
    const of = columnFacts(base, { view: 'joints', field })
    return of.ok ? of.sees.map(({ role: id }) => id) : []
  }
  expect(seers('size')).not.toContain('blind')
  expect(seers('size')).toContain('looker')
  expect(seers('zone')).toContain('blind')
  const paint = columnFacts(added(base).definition, { view: 'joints', field: FIELD })
  expect(paint).toMatchObject({ type: 'text', isCustom: true })
  expect(paint).not.toHaveProperty('unit')
})

/** Counted by hand in the packages (decision 0031, Adım 2). */
it('in the ready packages 243 columns have a name of their own', () => {
  const real = readRealDefinition()
  const compiled = compileAccess(real)
  const tables = [...compiled.tables.values()].filter(({ edit }) => edit === 'inline')
  const own = tables.flatMap((table) => ownColumns(real, table).map((field) => [table.id, field]))
  expect([tables.length, own.length]).toEqual([25, 243])
  const listed = tables.flatMap(({ id }) => designColumns(real, id, compiled) ?? [])
  expect(listed.filter(({ field }) => field !== null)).toHaveLength(243)
  const fixed = designColumns(real, 'weld_log_grid', compiled)?.filter(
    ({ field }) => field === null,
  )
  expect(fixed?.map(({ place, why, of }) => [place, why, of?.['en']])).toEqual([
    ['iso.revision', 'linked', 'Isometrics'],
    ['group:sides', 'heading', undefined],
    ...[0, 1, 2, 3].map((at) => [`welders[${String(at)}]`, 'repeated', undefined]),
    ['inspection_state', 'program', undefined],
    ['group:ndt', 'heading', undefined],
    ['test_package.test_release_date', 'linked', undefined],
    ['test_package.test_date', 'linked', undefined],
  ])
  for (const [view = '', field = ''] of [own[0], own[120], own[242]].map((one) => one ?? [])) {
    const plan = planRenameColumn(real, { view, field, label: 'Zz name' }, compiled)
    expect(plan.ok, `${view} ${field}`).toBe(true)
  }
})
