// The lists a column that is added may be given (decision 0031, 6b-3): whatever is offered can be saved and nothing else
// (K52), and the list that is written for one column is that column's alone (K48).
import { setIn, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { entries, get, keys, str } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  choiceLists,
  columnFacts,
  columnPlaces,
  compileAccess,
  designColumns,
  planAddColumn,
  planRenameColumn,
  tableLayout,
} from '../../src/index.ts'
import type { NewColumn } from '../../src/index.ts'
import { change, readRealDefinition, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  added,
  compiled,
  everythingToldTo,
  FIELD,
  gone,
  idsOf,
  JOINTS,
  LIST,
  OTHER_FIELD,
  OWNER,
  returned,
} from './support.ts'

const SHIFT = { type: 'choice', label: 'Shift', options: ['Day', 'Night'] } as const
const idsIn = (definition: JsonObject): readonly string[] =>
  (choiceLists(definition, 'joints') ?? []).map(({ id }) => id).sort()
const asked = (definition: JsonObject, list: string): unknown => {
  const column: NewColumn = { type: 'choice', label: 'Third', after: 'zone', list }
  const plan = planAddColumn(definition, { view: 'joints', column }, idsOf(OTHER_FIELD), OWNER)
  return plan.ok ? 'added' : plan
}
const NO_LIST = { ok: false, code: 'validation_failed', problems: [{ at: 'list', rule: 'enum' }] }

describe('the lists of the project', () => {
  it('are told with their names and those of the options that are open, in their order', () => {
    const base = change(
      JOINTS,
      { at: ['option_lists', 'ends', 'items', 0, 'order'], set: 2 },
      { at: ['option_lists', 'ends', 'items', 1, 'order'], set: 1 },
    )
    expect(choiceLists(base, 'joints')?.find(({ id }) => id === 'ends')).toEqual({
      ...{ id: 'ends', label: named('ends'), options: [named('right'), named('left')] },
    })
  })

  it('without one of which every option is closed, and one that is not there', () => {
    const closed = change(
      JOINTS,
      ...[0, 1].map((i) => ({ at: ['option_lists', 'zones', 'items', i, 'active'], set: false })),
      { at: ['record_types', 'joint', 'fields', 'zone', 'default'], remove: true },
    )
    expect(idsIn(JOINTS)).toContain('zones')
    expect(idsIn(closed)).not.toContain('zones')
    expect(asked(JOINTS, 'zones')).toBe('added')
    for (const list of ['zones', 'nothing', 'constructor', ''])
      expect(asked(closed, list), list).toEqual(NO_LIST)
  })

  it('of no table: there is none, or nothing is typed into it', () => {
    expect(choiceLists(JOINTS, 'nowhere')).toBeNull()
    const base = change(JOINTS, { at: ['views', 'joints', 'edit'], set: 'form' })
    expect(choiceLists(base, 'joints')).toBeNull()
  })
})

describe('the list of one column', () => {
  const { definition } = added(JOINTS, SHIFT)

  it('is offered to no other, and cannot be asked for', () => {
    expect(idsIn(definition)).toEqual(idsIn(JOINTS))
    expect(asked(definition, LIST)).toEqual(NO_LIST)
  })

  it('stays while the column is in the archive, still offered to nobody, and is its list again', () => {
    const away = gone(definition, FIELD)
    expect(get(away['option_lists'], LIST)).toEqual(get(definition['option_lists'], LIST))
    expect(idsIn(away)).toEqual(idsIn(JOINTS))
    expect(asked(away, LIST)).toEqual(NO_LIST)
    const back = returned(away, FIELD)
    expect(get(back['option_lists'], LIST)).toEqual(get(definition['option_lists'], LIST))
    const fields = get(get(get(back, 'record_types'), 'joint'), 'fields')
    expect(get(get(fields, FIELD), 'options')).toBe(LIST)
  })

  it('is called something, and nobody is told what', () => {
    const base = change(definition, {
      at: ['roles', 'house'],
      set: role({
        ...{ label: named('house'), party_kind: 'main_contractor' },
        records: { joint: ['read', 'create', 'update', 'export'] },
      }),
    })
    const secret = change(base, { at: ['option_lists', LIST, 'label'], set: named('OLDNAME') })
    const renamed = planRenameColumn(secret, { view: 'joints', field: FIELD, label: 'Turn' })
    if (!renamed.ok) throw new Error(renamed.code)
    for (const one of [secret, renamed.definition, returned(gone(secret, FIELD), FIELD)]) {
      const { access, models } = compiled(one)
      const said = JSON.stringify([
        everythingToldTo(compiled(one), ['house'], 'joint', { [FIELD]: 'option_1' }),
        choiceLists(one, 'joints'),
        columnPlaces(one, 'joints'),
        designColumns(one, 'joints', access),
        tableLayout(one, 'joints', access, models),
        columnFacts(one, { view: 'joints', field: FIELD }),
        added(one, { label: 'More', field: OTHER_FIELD, after: FIELD }).effect,
        renamed.effect,
      ])
      expect(said).toMatch(/Night/u)
      expect(said).not.toMatch(/OLDNAME/u)
    }
  })
})

describe('the ready packages', () => {
  const real = readRealDefinition()
  const access = compileAccess(real)
  const tables = [...access.tables.values()].filter(({ edit }) => edit === 'inline')
  const all = keys(real['option_lists'])
  const fieldId = (i: number): string => `field_${i.toString(16).padStart(12, '0')}`

  /** The table with one more column for each of the lists, and what the validator says of which of them. */
  function refusedAmong(view: string, lists: readonly string[]): readonly string[] {
    const type = access.tables.get(view)?.recordType ?? ''
    const label = named('x')
    const full = lists.reduce(
      (d, options, i) =>
        setIn(d, ['record_types', type, 'fields', fieldId(i)], {
          ...{ type: 'choice', options, label, custom: true },
        }),
      real,
    )
    const columns = [
      ...((get(get(real['views'], view), 'columns') ?? []) as readonly string[]),
      ...lists.map((_, i) => fieldId(i)),
    ]
    const errors = validateDefinition(setIn(full, ['views', view, 'columns'], columns))
    const isOf = (i: number, where: string): boolean => where.includes(fieldId(i))
    // whatever is wrong is wrong with one of them
    expect(
      errors.filter(({ where }) => !lists.some((_, i) => isOf(i, where))),
      view,
    ).toEqual([])
    return lists.filter((_, i) => errors.some(({ where }) => isOf(i, where)))
  }

  it.each(tables.map(({ id }) => id))('%s: what is offered is taken, the rest is refused', (id) => {
    const offered = (choiceLists(real, id, access) ?? []).map((one) => one.id)
    const others = all.filter((list) => !offered.includes(list))
    expect(offered.length).toBeGreaterThan(0)
    expect(refusedAmong(id, offered)).toEqual([])
    expect(refusedAmong(id, others)).toEqual(others)

    const after = columnPlaces(real, id, access)?.[0]?.after ?? ''
    const answer = (list: string): unknown => {
      const column: NewColumn = { type: 'choice', label: 'Zz list', after, list }
      const plan = planAddColumn(real, { view: id, column }, idsOf(FIELD), OWNER, access)
      return plan.ok ? 'added' : plan
    }
    for (const list of others) expect(answer(list), list).toEqual(NO_LIST)
    // one of each module: the others are refused or taken with it, as above
    const byModule = new Map(
      offered.map((list) => [str(get(get(real['option_lists'], list), 'module')), list]),
    )
    for (const list of byModule.values()) expect(answer(list), list).toBe('added')
  })

  it('37 for the weld log, none of another part of the program', () => {
    const offered = (choiceLists(real, 'weld_log_grid', access) ?? []).map(({ id }) => id)
    expect(offered).toHaveLength(37)
    const modules = entries(real['option_lists']).flatMap(([id, list]) =>
      offered.includes(id) ? [] : [get(list, 'module')],
    )
    expect(modules).toContain('tasks')
  })
})
