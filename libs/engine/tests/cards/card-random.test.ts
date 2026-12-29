// Cards of definitions drawn at random (decision 0032: K1, K2). Whatever a `detail` view and the first table name:
// every field that is seen stands on the card once, the order of the keys changes nothing, and with closed fields the
// card is, letter by letter, the one of a definition that never had them.
import { expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { random } from '../db/random-world.ts'
import { change } from '../support.ts'
import {
  accessTo,
  card,
  cellsOn,
  hidingFields,
  ofTable,
  placeOf,
  readsAll,
  turned,
  typedCard,
  unwritten,
  writesOn,
} from './card-fixture.ts'
import { definitionWith, fieldsOf, inRole, shownOf, writtenAt } from './random-cards.ts'
import { compileRecords, viewDefinition } from '../../src/index.ts'

const ROUNDS = 200

it('a card with fields closed at random is the one of a definition without them, each field once', () => {
  const next = random(732)
  const count = { cells: 0, closed: 0, linked: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const closed = fields.filter(() => next() < 0.3)
    const open = fields.filter((field) => !closed.includes(field))
    const hidden = inRole(closed)
    const whole = definitionWith(fields, written)
    const seen = card(change(whole, hidingFields(hidden)))
    expect(seen, `round ${String(round)}`).toEqual(card(definitionWith(open, written)))
    const stored = card(turned(change(whole, hidingFields(hidden))) as JsonObject)
    expect(stored, `round ${String(round)}, turned`).toEqual(seen)
    // the other fields of the made-up type stand on it too; a value past a link comes beside
    const cells = cellsOn(seen).filter((path) => /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u.test(path))
    expect(cells.toSorted(), `round ${String(round)}, once`).toEqual(shownOf(open).toSorted())
    count.cells += cells.length
    count.closed += closed.length
    count.linked += seen.tabs
      .flatMap(({ boxes }) => boxes)
      .filter(({ kind }) => kind === 'linked').length
  }
  expect(count.cells).toBeGreaterThan(2000)
  expect(count.closed).toBeGreaterThan(500)
  expect(count.linked).toBeGreaterThan(400)
})

const OPEN = { job: ['read'], person: ['read'], doc: ['read'], piece: ['read'], slip: ['read'] }
/** Its other fields, which no round changes; the two groups have others here. */
const DRAWN_ANEW = /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u

it('says of every place what its table says, once, and only where the person changes it', () => {
  const next = random(734)
  const count = { typed: 0, kept: 0, inTable: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const closed = fields.filter(() => next() < 0.2)
    const open = fields.filter((field) => !closed.includes(field))
    const kept = open.filter(() => next() < 0.3)
    const actions = ['read', ...(next() < 0.5 ? ['create'] : []), 'update']
    const rights = {
      records: { ...OPEN, letter: ['read'], asset: actions },
      readonly_fields: inRole(kept),
    }
    const whole = change(
      definitionWith(fields, written),
      readsAll({ ...rights, hidden_fields: inRole(closed) }),
    )
    const seen = typedCard(whole)
    expect(seen, at).toEqual(typedCard(change(definitionWith(open, written), readsAll(rights))))

    const writes = writesOn(seen)
    const places = writes.map(([, write]) => placeOf(write))
    expect(places, at).toEqual(writes.map(([path]) => path))
    expect(new Set(places).size, at).toBe(places.length)
    const mine = open.filter((field) => !kept.includes(field))
    expect(places.filter((path) => DRAWN_ANEW.test(path)).toSorted(), at).toEqual(
      shownOf(mine).toSorted(),
    )
    expect(JSON.stringify(unwritten(seen)), at).not.toContain('"write"')

    const on = new Map(writes)
    const table = viewDefinition(accessTo(whole), 'asset_table', { models: compileRecords(whole) })
    for (const { path, write } of table?.view.columns ?? []) {
      if (write === undefined || write.only === 'create') continue
      expect([path, on.get(path)], at).toEqual([path, ofTable(write)])
      count.inTable += 1
    }
    count.typed += places.length
    count.kept += kept.length
  }
  expect(count.typed).toBeGreaterThan(2000)
  expect(count.kept).toBeGreaterThan(500)
  expect(count.inTable).toBeGreaterThan(400)
})
