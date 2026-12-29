// The first arrangement of a card moves nothing (decision 0032, 7c: D1). It is written down from every field there is, and
// read again it is the card nobody has arranged: of every ready type, of types drawn at random, for whoever sees it all.
import { describe, expect, it } from 'vitest'
import { validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { rowsToDraw } from '../../src/cards/filled.ts'
import { cardOf, compileAccess, compileRecords, effectiveAccess } from '../../src/index.ts'
import type { CardDefinition } from '../../src/index.ts'
import { random } from '../db/random-world.ts'
import { change, person, readRealDefinition } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  ASSET_CARD,
  card,
  CARDS,
  cellsOn,
  hidingFields,
  PLAIN,
  turned,
  typedCard,
} from './card-fixture.ts'
import { EARLY } from './early.ts'
import { ALL_RUN, arrange, listsOn, placesOn, readyOf, withoutIds } from './layout-fixture.ts'
import { definitionWith, fieldsOf, inRole, shownOf, writtenAt } from './random-cards.ts'

const OWNER = person([], { accountOwner: true, isMember: false, partyId: null })

const expectSame = (is: CardDefinition, was: CardDefinition, at: string): void => {
  expect(withoutIds(is), at).toEqual(withoutIds(was))
}

describe.each([
  ['as they are', readRealDefinition()],
  ['of piping 1.3.0', EARLY],
])('the ready packages %s', (_, definition) => {
  const types = entries(get(definition, 'record_types')).map(([id]) => id)
  const arranged = types.reduce(
    (all, type) => arrange(all, readyOf(definition, type), type),
    definition,
  )
  const [before, after] = [compileAccess(definition), compileAccess(arranged)]
  const cardIn = (
    compiled: typeof before,
    who: Parameters<typeof effectiveAccess>[1],
    type: string,
    options: Parameters<typeof cardOf>[2] = {},
  ): CardDefinition | null => cardOf(effectiveAccess(compiled, who), type, options)

  it('have the same cards when every type is written down, for whoever sees all', () => {
    const models = compileRecords(definition)
    expect(types.length).toBeGreaterThan(20)
    for (const type of types) {
      const was = cardIn(before, OWNER, type, { models })
      const is = cardIn(after, OWNER, type, { models })
      expectSame(is as CardDefinition, was as CardDefinition, type)
    }
  })

  it('are as valid as before', () => {
    const errors = (one: JsonObject): readonly string[] =>
      validateDefinition(one).map(({ message }) => message)
    expect(errors(arranged)).toEqual(errors(definition))
  })

  it('keep every field and every list once on the cards of the other roles', () => {
    let cells = 0
    for (const [role] of entries(get(definition, 'roles')))
      for (const type of types) {
        const was = cardIn(before, person([role]), type)
        const is = cardIn(after, person([role]), type)
        expect(is === null, `${role}, ${type}`).toBe(was === null)
        if (was === null || is === null) continue
        expect(cellsOn(is).toSorted(), `${role}, ${type}`).toEqual(cellsOn(was).toSorted())
        expect(listsOn(is), `${role}, ${type}`).toEqual(listsOn(was))
        expect(is.header, `${role}, ${type}`).toEqual(was.header)
        cells += cellsOn(is).length
      }
    expect(cells).toBeGreaterThan(1000)
  })

  it('have a place for what is not drawn yet: it comes where it would have come', () => {
    for (const type of types) {
      const was = cardIn(before, OWNER, type, { runs: ALL_RUN }) as CardDefinition
      const is = cardIn(after, OWNER, type, { runs: ALL_RUN }) as CardDefinition
      expect(placesOn(is), type).toEqual(placesOn(was))
    }
  })
})

it('a long group of one field keeps the rows that say nothing, whatever else of the type is closed', () => {
  const definition = readRealDefinition()
  const layout = readyOf(definition, 'ndt_rule')
  const hidden = arrange(definition, { ...layout, hidden: ['note'] }, 'ndt_rule')
  const found = cardOf(effectiveAccess(compileAccess(hidden), OWNER), 'ndt_rule')
  const rates = found?.tabs.flatMap(({ boxes }) => boxes).find(({ kind }) => kind === 'group')
  if (rates?.kind !== 'group') throw new Error('no rates')
  expect(rates.rows.length).toBeGreaterThan(4)
  expect(rates.onlyFilled).toBeUndefined()
  expect(rowsToDraw(rates, { rates: {} }).length).toBe(0)
  const all = Object.fromEntries(rates.rows.map(({ item }) => [item, { rate: 0 }]))
  expect(rowsToDraw(rates, { rates: all })).toEqual(rates.rows)
})

const SECOND = { ...ASSET_CARD, sections: [{ label: named('Other'), fields: ['note', 'mass'] }] }
const MADE_UP: readonly (readonly [string, JsonObject])[] = [
  ['with a view, more of it by a module, and what is not drawn', CARDS],
  ['without a view', PLAIN],
  ['with two views', change(CARDS, { at: ['views', 'z_card'], set: SECOND })],
  ['with another first view', change(CARDS, { at: ['views', 'a_card'], set: SECOND })],
  [
    'with a section of which only the table is drawn',
    change(CARDS, {
      at: ['views', 'asset_card', 'sections'],
      set: [
        { label: named('Apart'), fields: ['total', 'places'] },
        { label: named('Both'), fields: ['image', 'group:ends', 'helpers'] },
        { fields: ['log', 'mass'] },
        { label: named('Lists'), fields: ['letter.about', 'letter.copied', 'note'] },
      ],
    }),
  ],
  [
    'with a table in parts',
    change(CARDS, {
      at: ['views', 'asset_card', 'sections'],
      set: [
        { label: named('One'), fields: ['s2.grade', 'group:ends:s2', 'places[1]'] },
        { label: named('Two'), fields: ['group:ends:s1', 'places', 't1.rate'] },
        { label: named('Three'), fields: ['group:trials:t2', 'job.note'] },
      ],
    }),
  ],
]

describe.each(MADE_UP)('a type %s', (_, definition) => {
  it.each(['asset', 'piece', 'letter', 'slip'])('has the same card written down: %s', (type) => {
    const arranged = arrange(definition, readyOf(definition, type), type)
    expectSame(typedCard(arranged, { id: type }), typedCard(definition, { id: type }), type)
    const was = card(definition, type, ALL_RUN)
    expect(placesOn(card(arranged, type, ALL_RUN))).toEqual(placesOn(was))
  })
})

describe('what is written down', () => {
  it('is the ready card with a name for everything, and no text that says itself', () => {
    const definition = change(CARDS, {
      at: ['views', 'asset_card', 'sections', 2],
      set: { label: named('Stuff'), fields: ['group:ends:s2', 'group:ends:s1'] },
    })
    const { tabs, hidden } = readyOf(definition)
    const [first, ...others] = tabs
    expect(hidden).toEqual([])
    expect(first?.boxes.map(({ fields, label }) => [label?.['en'], fields])).toEqual([
      [undefined, ['doc', 'twin']],
      ['Where en', ['job', 'keeper']],
      ['Made en', ['day', 'doc.title', 'total']],
      [undefined, ['places']],
      ['Stuff en, ends en', ['group:ends:s2']],
      ['Stuff en, ends en', ['group:ends:s1']],
      ['Tests en', ['mass']],
      ['Pieces en', ['helpers']],
      ['Site', ['shade']],
      [undefined, []],
      [undefined, ['log']],
      [undefined, []],
    ])
    expect(first?.boxes.map(({ id }) => id).filter((id) => !id.startsWith('box_'))).toEqual([
      ...['parents', 'rest', 'custom'],
    ])
    expect(others.map(({ boxes }) => boxes.map(({ fields }) => fields))).toEqual([
      ...[[['group:trials']], [['letter.about']], [['letter.copied']], [['piece.asset']]],
    ])
  })

  it('says the same of a definition whose keys are the other way round, and of one that is arranged', () => {
    const layout = readyOf(CARDS)
    expect(readyOf(turned(CARDS) as JsonObject)).toEqual(layout)
    expect(readyOf(arrange(CARDS, { tabs: layout.tabs.slice(0, 1), hidden: ['mass'] }))).toEqual(
      layout,
    )
  })

  it('is nothing of a type there is not', () => {
    expect(() => readyOf(CARDS, 'gone')).toThrow('no layout')
  })
})

it('a card drawn at random is the same when it is written down, and with fields closed it has each once', () => {
  const next = random(735)
  const count = { cells: 0, closed: 0, tabs: 0 }
  for (let round = 0; round < 120; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const whole = definitionWith(fields, writtenAt(next, fields))
    const arranged = arrange(whole, readyOf(whole))
    expectSame(typedCard(arranged), typedCard(whole), at)
    expect(placesOn(card(arranged, 'asset', ALL_RUN)), at).toEqual(
      placesOn(card(whole, 'asset', ALL_RUN)),
    )
    const closed = fields.filter(() => next() < 0.3)
    const seen = card(change(arranged, hidingFields(inRole(closed))))
    const cells = cellsOn(seen).filter((path) => /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u.test(path))
    const open = fields.filter((field) => !closed.includes(field))
    expect(cells.toSorted(), at).toEqual(shownOf(open).toSorted())
    expect(listsOn(seen), at).toEqual(listsOn(card(change(whole, hidingFields(inRole(closed))))))
    count.cells += cells.length
    count.closed += closed.length
    count.tabs += seen.tabs.length
  }
  expect(count.cells).toBeGreaterThan(1200)
  expect(count.closed).toBeGreaterThan(300)
  expect(count.tabs).toBeGreaterThan(360)
})
