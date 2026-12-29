// A column that comes, is called another name, goes and comes back, on a card the project has arranged (decision 0032, 7c:
// D3). What the card says of it stays written while it is gone.
import { validateDefinition } from '@qualitek/definition'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  cardOf,
  compileAccess,
  effectiveAccess,
  planArchiveColumn,
  planRenameColumn,
} from '../../src/index.ts'
import type { CardDefinition } from '../../src/index.ts'
import { boxOf, cellsOn, inBox } from '../cards/card-fixture.ts'
import {
  arrange,
  box,
  boxesOn,
  CUSTOM,
  general,
  readyOf,
  REST,
  tab,
} from '../cards/layout-fixture.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import { added, FIELD, gone, JOINTS, OTHER_FIELD, OWNER, returned } from './support.ts'

function card(definition: JsonObject): CardDefinition {
  expect(validateDefinition(definition).filter(({ kind }) => kind !== 'info')).toEqual([])
  const found = cardOf(effectiveAccess(compileAccess(definition), OWNER), 'joint')
  if (found === null) throw new Error('no card')
  return found
}
const arranged = (
  definition: JsonObject,
  tabs: CardLayout['tabs'],
  hidden: readonly string[] = [],
): JsonObject => arrange(definition, { tabs, hidden }, 'joint')
const layoutIn = (definition: JsonObject): unknown =>
  get(get(definition['record_types'], 'joint'), 'card_layout')
/** The box of the card that has the field; null: it is nowhere. */
const boxWith = (one: CardDefinition, field: string): string | null =>
  boxesOn(one).find((inside) => inBox(inside).includes(field))?.id ?? null

const ADDED = added(JOINTS).definition
const CLOSED_REST = {
  id: 'general',
  boxes: [box(1, ['zone']), { ...REST, off: true as const }, CUSTOM],
}

describe('a column of an arranged card', () => {
  it.each([
    ['while the rest is open', general(box(1, ['zone']))],
    ['while the rest is closed', CLOSED_REST],
  ])('that is added is seen among the added ones: %s', (_, first) => {
    const { definition } = added(arranged(JOINTS, [first]))
    expect(boxWith(card(definition), FIELD)).toBe('custom')
    expect(layoutIn(definition)).toEqual({ tabs: [first], hidden: [] })
  })

  it('has its new name where it stands, also as the name of a box that has none of its own', () => {
    const [table, plain] = [box(1, ['helpers']), box(2, [FIELD], { label: named('Own') })]
    const before = arranged(ADDED, [general(table), tab(1, [plain])])
    const label = (definition: JsonObject, field: string): unknown => {
      const plan = planRenameColumn(definition, { view: 'joints', field, label: 'Coat' })
      if (!plan.ok) throw new Error(JSON.stringify(plan))
      const inside = boxOf(card(plan.definition), 'facts', plain.id)
      return [inside.label?.['en'], inside.fields[0]?.label['en']]
    }
    expect(label(before, FIELD)).toEqual(['Own en', 'Coat'])
    const renamed = change(before, {
      at: ['record_types', 'joint', 'fields', 'helpers', 'label'],
      set: named('Crew'),
    })
    const name = (definition: JsonObject): string | undefined =>
      boxesOn(card(definition)).find(({ id }) => id === table.id)?.label?.['en']
    expect([name(before), name(renamed)]).toEqual(['helpers en', 'Crew en'])
  })

  const boxed = arranged(ADDED, [
    general(box(1, ['zone', FIELD, 'size'])),
    tab(1, [box(2, ['span'])]),
  ])
  const hidden = arranged(ADDED, [general(box(1, ['zone', 'size']))], [FIELD, 'span'])
  it.each([
    ['in a box, of the project', boxed, FIELD, 'box_000000000001'],
    ['in a tab of its own, of the package', boxed, 'span', 'box_000000000002'],
    ['hidden, of the project', hidden, FIELD, null],
    ['hidden, of the package', hidden, 'span', null],
  ])('goes, and comes back to where it was: %s', (_, definition, field, where) => {
    const before = card(definition)
    expect(boxWith(before, field)).toBe(where)
    const without = gone(definition, field)
    expect(layoutIn(without)).toEqual(layoutIn(definition))
    expect(cellsOn(card(without))).toEqual(cellsOn(before).filter((path) => path !== field))
    // whatever else comes meanwhile
    const other = added(without, { field: OTHER_FIELD, label: 'Wax' }).definition
    expect(boxWith(card(other), OTHER_FIELD)).toBe('custom')
    expect(card(returned(without, field))).toEqual(before)
  })

  it('is kept by a section of a view, and by no box', () => {
    const definition = change(ADDED, {
      at: ['views', 'joint_card'],
      set: {
        ...{ type: 'detail', module: 'jobs', label: named('joint card'), record_type: 'joint' },
        sections: [{ label: named('Own'), fields: [FIELD] }],
      },
    })
    const inBoxes = arrange(ADDED, readyOf(definition, 'joint'), 'joint')
    const refused = (one: JsonObject): unknown =>
      planArchiveColumn(one, { view: 'joints', field: FIELD }).ok
    expect([definition, inBoxes].map(refused)).toEqual([false, true])
    expect(JSON.stringify(layoutIn(inBoxes))).toContain(FIELD)
  })
})
