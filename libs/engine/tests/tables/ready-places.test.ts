// The numbered places of the ready tables (decision 0031, 6b-5), by hand: which links have them, that a third place can be
// added to a heading that is there, and that the last one can be taken away. It changes with the packages.
import { entries, get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  compileAccess,
  designColumns,
  placeFacts,
  planAddGroupField,
  planEditPlaces,
} from '../../src/index.ts'
import type { EditPlaces } from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'
import { FIELD, idsOf, OWNER } from './support.ts'

const real = readRealDefinition()
const compiled = compileAccess(real)
const AT = { view: 'weld_log_grid', field: 'welders' }
const plan = (asked: Partial<EditPlaces>): ReturnType<typeof planEditPlaces> =>
  planEditPlaces(real, { ...AT, names: [], added: [], removesLast: false, ...asked }, compiled)

describe('the places of the ready packages', () => {
  it('are of one link, and nothing keeps the last', () => {
    const found = entries(real['record_types']).flatMap(([type, def]) =>
      entries(get(def, 'fields')).flatMap(([field, one]) =>
        get(one, 'slots') === true ? [`${type}.${field}`] : [],
      ),
    )
    expect(found).toEqual(['weld.welders'])
    const facts = placeFacts(real, AT, compiled)
    if (!facts.ok) throw new Error(facts.code)
    expect(facts.items.map(({ name, keptBy }) => [name['en'], keptBy])).toEqual([
      ...['Root, Welder 1', 'Root, Welder 2', 'Cap, Welder 1', 'Cap, Welder 2'].map((name) => [
        ...[name, []],
      ]),
    ])
  })

  it('a third place comes under the heading that is there', () => {
    const done = plan({ added: [{ group: 'Root', label: 'Welder 3', after: 'welders[1]' }] })
    if (!done.ok) throw new Error(done.code)
    expect(done.effect.added).toMatchObject([
      { place: 4, name: { en: 'Root, Welder 3' }, after: { en: 'Root, Welder 2' } },
    ])
    expect(accessDiff(real, done.definition)).toEqual(accessDiff(real, real))
  })

  it('the last one goes with its heading of the file that is read in', () => {
    const done = plan({ removesLast: true })
    if (!done.ok) throw new Error(JSON.stringify(done))
    expect(done.effect.removed).toMatchObject({ place: 3, imports: ['WELDER 4'] })
    expect(JSON.stringify(done.definition)).not.toContain('welders[3]')
  })

  it('a field is added to each group that is open, and the page says which that are', () => {
    const groups = [...compiled.tables.keys()].flatMap((view) =>
      (designColumns(real, view, compiled) ?? []).flatMap(({ group }) =>
        group === undefined ? [] : [{ view, ...group }],
      ),
    )
    expect(groups.length).toBeGreaterThan(2)
    for (const { view, id, isOpen } of groups) {
      const column = { type: 'text' as const, label: 'Certificate no' }
      const done = planAddGroupField(
        real,
        { view, group: id, column },
        idsOf(FIELD),
        OWNER,
        compiled,
      )
      expect(done.ok ? true : done.code, `${view} ${id}`).toBe(isOpen ? true : 'group_not_open')
    }
  })
})
