// Another order of a table for everybody, and what starts hidden in it (decision 0031, 6b-6; K38 to K40).
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import { compileAccess, compileRecords, neededColumns, planArrange } from '../../src/index.ts'
import type { ArrangeColumns, ArrangePlan } from '../../src/index.ts'
import { change, readRealDefinition } from '../support.ts'
import { gone, JOINTS, returned } from './support.ts'

const ID = '0123456789ab'
const NEXT_ID = 'ba9876543210'
const LAYOUT = ['views', 'joints', 'layout']

/** The number stays at the left; it is written in the middle of the columns. */
const BASE = change(JOINTS, { at: ['views', 'joints', 'frozen'], set: ['joint_no'] })
const columnsOf = (definition: JsonObject, view = 'joints'): readonly string[] =>
  compileAccess(definition)
    .tables.get(view)
    ?.columns.flatMap(({ path, frozen }) => (frozen ? [] : [path])) ?? []
const READY = columnsOf(BASE)
const layoutOf = (definition: JsonObject): unknown =>
  get(get(definition['views'], 'joints'), 'layout')

const ask = (
  definition: JsonObject,
  asked: Partial<ArrangeColumns> = {},
  id = ID,
): ReturnType<typeof planArrange> =>
  planArrange(
    definition,
    { view: 'joints', order: columnsOf(definition), hidden: [], ...asked },
    id,
  )
function planned(...asked: Parameters<typeof ask>): ArrangePlan {
  const plan = ask(...asked)
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan
}
/** The columns of the definition with `path` to the right of another; null: first. */
function put(definition: JsonObject, path: string, after: string | null): readonly string[] {
  const rest = columnsOf(definition).filter((one) => one !== path)
  return rest.toSpliced(after === null ? 0 : rest.indexOf(after) + 1, 0, path)
}
const paths = (all: readonly { readonly path: string }[]): readonly string[] =>
  all.map(({ path }) => path)
/** Records that need nothing, so that everything can be hidden. */
const LOOSE = change(
  BASE,
  { at: ['views', 'joints', 'where'], set: { field: 'zone', is: 'north' } },
  { at: ['views', 'joints', 'new_row'], remove: true },
)

describe('a table that is arranged', () => {
  const plan = planned(BASE, { order: put(BASE, 'boss', 'size'), hidden: ['span', 'boss'] })

  it('has the arrangement in its view, and nothing else in the definition is another', () => {
    expect(layoutOf(plan.definition)).toEqual({
      ...{ id: ID, order: put(BASE, 'boss', 'size'), hidden: ['boss', 'span'] },
    })
    expect(change(plan.definition, { at: LAYOUT, remove: true })).toEqual(BASE)
    expect(validateDefinition(plan.definition).filter(({ kind }) => kind !== 'info')).toEqual([])
    expect(JSON.stringify(plan.patch)).not.toMatch(/columns|record_types|roles/u)
    expect(plan.recordType).toBe('joint')
  })

  it('is as it was with the patch back, also when it was arranged before', () => {
    const later = planned(plan.definition, { hidden: [] }, NEXT_ID)
    for (const [is, was] of [
      [plan, BASE],
      [later, plan.definition],
    ] as const) {
      const back = applyPatch(is.definition, is.inverse)
      expect(back.ok && back.definition).toEqual(was)
    }
  })

  it('has no order written when it stands as its view does', () => {
    expect(layoutOf(planned(BASE, { hidden: ['span'] }).definition)).toEqual({
      ...{ id: ID, order: [], hidden: ['span'] },
    })
  })

  it('put back as it was made keeps the arrangement, with a new id and nothing in it', () => {
    const back = planned(plan.definition, { order: READY, hidden: [] }, NEXT_ID)
    expect(layoutOf(back.definition)).toEqual({ id: NEXT_ID, order: [], hidden: [] })
    expect(columnsOf(back.definition)).toEqual(READY)
  })

  it('keeps a heading in one piece, whatever is asked for', () => {
    const order = ['right.metal', ...READY.filter((path) => path !== 'right.metal')]
    const { definition, effect } = planned(BASE, { order })
    expect(columnsOf(definition).slice(0, 3)).toEqual(['right.metal', 'right.heat', 'firm'])
    expect(get(layoutOf(definition) as JsonObject, 'order')).toEqual(columnsOf(definition))
    expect(effect.moved.map(({ path, after }) => [path, after?.['en']])).toEqual([
      ['right.heat', undefined],
      ['right.heat', 'right en, metal en'],
    ])
  })
})

describe('what it does', () => {
  it('names what was moved and what it stands behind now, and none of the others', () => {
    const { effect } = planned(BASE, { order: put(BASE, 'created_at', null) })
    expect(effect).toMatchObject({ kind: 'arrange', hidden: [], shown: [], filledUnseen: [] })
    expect(effect.table).toMatchObject({ en: 'joints en' })
    expect(paths(effect.moved)).toEqual(['created_at'])
    expect(effect.moved[0]?.after).toBeNull()
    const other = planned(BASE, { order: put(BASE, 'zone', 'boss') }).effect
    expect(other.moved.map(({ label, after }) => [label['en'], after?.['en']])).toEqual([
      ['zone en', 'boss en'],
    ])
  })

  it('names a heading that was moved, and a column that was moved under it', () => {
    const heading = ['left.heat', 'left.metal']
    const order = [...heading, ...READY.filter((path) => !heading.includes(path))]
    const [moved] = planned(BASE, { order }).effect.moved
    expect(moved).toMatchObject({ path: 'left.heat', label: { en: 'left en' }, after: null })
    const inside = planned(BASE, { order: put(BASE, 'left.heat', 'left.metal') }).effect.moved
    expect(inside.map(({ path, within, after }) => [path, within?.['en'], after?.['en']])).toEqual([
      ['left.heat', 'left en', 'left en, metal en'],
    ])
  })

  it('names what is hidden and what is open again, not what stays hidden', () => {
    const one = planned(BASE, { hidden: ['span', 'boss'] })
    expect(paths(one.effect.hidden)).toEqual(['span', 'boss'])
    const other = planned(one.definition, { hidden: ['boss', 'ways'] }, NEXT_ID).effect
    expect([paths(other.hidden), paths(other.shown)]).toEqual([['ways'], ['span']])
    expect(other.hidden[0]?.label).toMatchObject({ en: 'ways en' })
  })

  it('names what a new row is still given of the hidden ones', () => {
    const base = change(BASE, {
      at: ['views', 'joints', 'new_row', 'carry'],
      set: ['zone', { field: 'plan', with: ['piece', 'size'] }],
    })
    const hidden = ['boss', 'zone', 'size', 'piece']
    const { effect, definition } = planned(base, { hidden })
    expect(paths(effect.filledUnseen)).toEqual(['piece', 'zone', 'size'])
    // of those that were hidden before nothing is said again
    const later = planned(definition, { hidden: [...hidden, 'span'] }, NEXT_ID)
    expect(later.effect.filledUnseen).toEqual([])
  })
})

describe('is refused', () => {
  const rule = (...asked: Parameters<typeof ask>): unknown => {
    const plan = ask(...asked)
    return plan.ok ? null : plan
  }
  const wrong = (at: string, what: string): object => ({
    ...{ ok: false, code: 'validation_failed', problems: [{ at, rule: what }] },
  })

  it.each<[string, Partial<ArrangeColumns>, string, string]>([
    ['without one of the columns', { order: READY.slice(1) }, 'order', 'required'],
    ['with one twice', { order: [...READY, 'zone'] }, 'order', 'uniqueItems'],
    ['with one that is none', { order: [...READY, 'nobody'] }, 'order', 'enum'],
    ['with a frozen one', { order: [...READY, 'joint_no'] }, 'order', 'enum'],
    ['to hide what is none', { hidden: ['nobody'] }, 'hidden', 'enum'],
    ['to hide one twice', { hidden: ['boss', 'boss'] }, 'hidden', 'uniqueItems'],
    ['to hide a frozen one', { hidden: ['joint_no'] }, 'hidden', 'enum'],
    ['when nothing would be another', {}, '$', 'same'],
  ])('%s', (_name, asked, at, what) => {
    expect(rule(BASE, asked)).toEqual(wrong(at, what))
  })

  it('as the same again, whatever was arranged before', () => {
    const { definition } = planned(BASE, { order: put(BASE, 'boss', 'size'), hidden: ['span'] })
    expect(rule(definition, { hidden: ['span'] }, NEXT_ID)).toEqual(wrong('$', 'same'))
  })

  it('to hide what a new row needs, in each of its columns; to move it is not', () => {
    const table = compileAccess(BASE).tables.get('joints')
    const needed = table && neededColumns(table, compileRecords(BASE))
    // one with a value to begin with, one that a condition may do without and one nobody needs are none
    expect([...(needed ?? [])]).toEqual(['firm', 'plan', 'joint_no', 'hands[0]', 'hands[1]'])
    for (const path of ['firm', 'plan', 'hands[0]', 'hands[1]']) {
      expect(rule(BASE, { hidden: ['boss', path] }), path).toEqual(wrong('hidden', 'needed'))
      expect(rule(BASE, { order: put(BASE, path, 'boss') }), path).toBeNull()
    }
  })

  it('not where no row is added under the table', () => {
    expect(rule(LOOSE, { hidden: ['firm', 'plan', 'hands[0]'] })).toBeNull()
  })

  it('to hide the last that is seen', () => {
    const open = change(LOOSE, { at: ['views', 'joints', 'frozen'], remove: true })
    const all = columnsOf(open)
    expect(rule(open, { hidden: all })).toEqual(wrong('hidden', 'last'))
    expect(rule(open, { hidden: all.slice(1) })).toBeNull()
    // the frozen ones are left
    expect(rule(LOOSE, { hidden: READY })).toBeNull()
  })

  it('where there is no such table, or a form is filled in instead', () => {
    expect(rule(BASE, { view: 'nobody' })).toEqual({ ok: false, code: 'not_found' })
    const form = change(BASE, { at: ['views', 'joints', 'edit'], set: 'form' })
    expect(rule(form, { hidden: ['boss'] })).toEqual({ ok: false, code: 'not_found' })
  })

  it('in a definition that is not valid by the rules of today', () => {
    const old = change(BASE, { at: ['views', 'joints', 'filters'], set: ['nobody'] })
    expect(rule(old, { hidden: ['boss'] })).toMatchObject({ code: 'definition_outdated' })
  })

  it('is an error of the caller with an id that is none, or the one in force', () => {
    const { definition } = planned(BASE, { hidden: ['span'] })
    for (const id of ['', 'field_012345', '0123456789AB', `${ID}0`])
      expect(() => ask(BASE, { hidden: ['span'] }, id), id).toThrow(RangeError)
    expect(() => ask(definition, { hidden: [] }, ID)).toThrow(RangeError)
  })
})

describe('the names in it that are no column today', () => {
  const FIRST = put(BASE, 'span', null)
  const withLayout = (order: readonly string[], hidden: readonly string[]): JsonObject =>
    change(BASE, { at: LAYOUT, set: { id: ID, order, hidden } })
  const orderOf = (definition: JsonObject): readonly string[] =>
    get(layoutOf(definition) as JsonObject, 'order') as readonly string[]

  it('go along beside what they stood behind, and hidden if they were', () => {
    const order = FIRST.flatMap((path) =>
      path === 'size' ? ['size', 'nobody', 'nobody.else'] : path,
    )
    const now = withLayout(order, ['nobody', 'zone'])
    const next = planned(now, { order: put(now, 'size', 'boss'), hidden: ['ways'] }, NEXT_ID)
    const after = orderOf(next.definition)
    const at = after.indexOf('size')
    expect(after.slice(at - 1, at + 3)).toEqual(['boss', 'size', 'nobody', 'nobody.else'])
    expect(layoutOf(next.definition)).toMatchObject({ hidden: ['ways', 'nobody'] })
    // nothing is said of them
    expect(JSON.stringify(next.effect)).not.toContain('nobody')
  })

  it('stay first when they were', () => {
    const now = withLayout(['nobody', ...FIRST], [])
    const next = planned(now, { order: put(now, 'span', 'boss') }, NEXT_ID)
    expect(orderOf(next.definition)[0]).toBe('nobody')
  })

  it('a column that was taken away finds its place and starts hidden again, arranged or not', () => {
    const arranged = planned(BASE, {
      order: put(BASE, 'span', 'boss'),
      hidden: ['span'],
    }).definition
    const away = gone(arranged, 'span')
    const later = planned(away, { order: put(away, 'boss', null) }, NEXT_ID).definition
    for (const definition of [away, later]) {
      const columns = compileAccess(returned(definition, 'span')).tables.get('joints')?.columns
      const at = columns?.findIndex(({ path }) => path === 'span') ?? 0
      expect(columns?.[at - 1]?.path).toBe('boss')
      expect(columns?.[at]?.startsHidden).toBe(true)
    }
  })

  it('stay where the order is that of the view again and something is hidden', () => {
    const now = withLayout(['nobody', ...FIRST], [])
    const next = planned(now, { order: READY, hidden: ['zone'] }, NEXT_ID)
    expect(orderOf(next.definition)).toEqual(['nobody', ...READY])
    expect(columnsOf(next.definition)).toEqual(READY)
  })

  it('go when the table is put back as it was made', () => {
    const now = withLayout(['nobody', ...FIRST], ['nobody', 'zone'])
    const next = planned(now, { order: READY }, NEXT_ID)
    expect(layoutOf(next.definition)).toEqual({ id: NEXT_ID, order: [], hidden: [] })
  })

  it('are left out where there would be more than an arrangement takes', () => {
    const many = Array.from({ length: 400 - FIRST.length }, (_, i) => `gone_${String(i)}`)
    // of the view that was made shorter since
    const now = withLayout([...FIRST, ...many], many)
    const wider = change(now, {
      at: ['views', 'joints', 'columns'],
      set: [...(get(get(now['views'], 'joints'), 'columns') as readonly string[]), 'created_by'],
    })
    const next = planned(wider, { order: put(wider, 'boss', null), hidden: ['span'] }, NEXT_ID)
    expect(orderOf(next.definition)).toHaveLength(400)
    expect(orderOf(next.definition)).toEqual(
      expect.arrayContaining([...columnsOf(wider), 'gone_0']) as unknown,
    )
    expect(orderOf(next.definition)).not.toContain(many.at(-1))
  })

  it('of a linked record under the heading of its place do not pull the heading along', () => {
    const night = { tr: 'gece', en: 'night' }
    const base = change(
      BASE,
      {
        at: ['record_types', 'joint', 'fields', 'hands', 'slot_labels'],
        set: ['one', 'two'].map((name) => ({ label: { tr: name, en: name }, group: night })),
      },
      { at: ['modules', 'jobs', 'menu'], set: ['joints', 'hands'] },
      { at: ['record_types', 'hand', 'describe'], set: ['state'] },
      {
        at: ['views', 'hands'],
        set: {
          ...{ type: 'grid', module: 'jobs', label: { tr: 'eller', en: 'hands' } },
          ...{ record_type: 'hand', columns: ['hand_no', 'nick'], edit: 'inline' },
        },
      },
    )
    const NAMES = ['hands[1].nick', 'hands[0]', 'hands[1]']
    const others = columnsOf(base).filter((path) => !NAMES.includes(path))
    const [one = '', ...rest] = others
    const start = planned(base, { order: [one, ...NAMES, ...rest] }).definition
    const away = gone(start, 'nick', 'hands')
    expect(columnsOf(away)).toEqual([one, 'hands[0]', 'hands[1]', ...rest])
    const moved = [...others, 'hands[0]', 'hands[1]']
    const later = planned(away, { order: moved }, NEXT_ID).definition
    expect(columnsOf(later)).toEqual(moved)
    expect(columnsOf(returned(later, 'nick', 'hands'))).toEqual([...others, ...NAMES])
  })
})

it('the ready weld log: what is moved, hidden and needed, by hand', () => {
  const real = readRealDefinition()
  const compiled = compileAccess(real)
  const models = compileRecords(real)
  const view = 'weld_log_grid'
  const table = compiled.tables.get(view)
  if (table === undefined) throw new Error(view)
  expect([...neededColumns(table, models)].toSorted()).toEqual([
    'company',
    'iso',
    'weld_no',
    'weld_type',
  ])
  const order = columnsOf(real, view).filter((path) => path !== 'wps')
  const asked = { view, order: order.toSpliced(order.indexOf('size_inch') + 1, 0, 'wps') }
  const plan = planArrange(real, { ...asked, hidden: ['fluid_code'] }, ID, compiled, models)
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  expect(plan.effect.moved.map(({ label, after }) => [label['en'], after?.['en']])).toEqual([
    ['WPS', 'Diameter'],
  ])
  expect(paths(plan.effect.hidden)).toEqual(['fluid_code'])
  expect(paths(plan.effect.filledUnseen)).toEqual(['fluid_code'])
})
