// A card the project has arranged (decision 0032, 7c): where each name stands (D2), and that what is hidden is nowhere on it
// while the record itself says the same (D4).
import { describe, expect, it } from 'vitest'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { pastLinks } from '../../src/cards/card.ts'
import { readerOf } from '../../src/cards/fields.ts'
import { compileAccess } from '../../src/index.ts'
import type { CardDefinition } from '../../src/index.ts'
import { random } from '../db/random-world.ts'
import type { Random } from '../db/random-world.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessTo,
  ASSET_CARD,
  boxOf,
  card,
  CARDS,
  cellsOn,
  hidingFields,
  inBox,
  tabOf,
  turned,
  typedCard,
  writesOn,
} from './card-fixture.ts'
import {
  arrange,
  box,
  boxesOn,
  CUSTOM,
  general,
  listsOn,
  readyOf,
  REST,
  tab,
} from './layout-fixture.ts'
import type { WrittenBox } from './layout-fixture.ts'
import {
  definitionWith,
  fieldsOf,
  inRole,
  isGroup,
  ITEMS,
  shownOf,
  shuffled,
  writtenAt,
} from './random-cards.ts'
import type { Field } from './random-cards.ts'

/** The card of the made-up type with this on it, and what is hidden. */
const arranged = (tabs: CardLayout['tabs'], hidden: readonly string[] = []): JsonObject =>
  arrange(CARDS, { tabs, hidden })
const drawn = (one: CardDefinition, id = 'general'): readonly unknown[] =>
  (tabOf(one, id)?.boxes ?? []).map((inside) => [inside.id, inBox(inside)])

describe('an arranged card', () => {
  it('has the tabs and boxes that are written, and the rest where it belongs', () => {
    const size = box(1, ['mass', 'day'], { label: named('Size') })
    const checks = tab(1, [box(2, ['group:ends']), box(3, ['shade'], { label: named('Look') })], {
      label: named('Checks'),
    })
    const seen = card(arranged([general(size), checks, tab(2, [box(4, ['letter.about'])])]))
    expect(seen.tabs.map(({ id, label }) => [id, label?.['en']])).toEqual([
      ['general', undefined],
      ['tab_000000000001', 'Checks en'],
      ['tab_000000000002', 'letter en, about en'],
      ['links', undefined],
      ['history', undefined],
    ])
    expect(drawn(seen)).toEqual([
      [size.id, ['mass', 'day']],
      // in the order of the table, then by id
      ['rest', ['asset_no', 'keeper', 'doc', 'job', 'note', 'reason', 'twin']],
      ['group:trials', expect.arrayContaining(['t1.rate'])],
      ['links:helpers', ['helpers']],
      ['rows:log', ['log']],
      ['places:places', ['places[0]', 'places[1]', 'places[2]']],
      ['custom', ['extra', 'bonus']],
    ])
    expect(tabOf(seen, checks.id)?.boxes.map(({ id, label }) => [id, label?.['en']])).toEqual([
      ['box_000000000002', 'ends en'],
      ['box_000000000003', 'Look en'],
    ])
    expect(tabOf(seen, 'links')?.boxes.map(({ id }) => id)).toEqual([
      ...['own_links', 'linked:asset.twin', 'linked:letter.copied', 'linked:piece.asset'],
      'linked:slip.of',
    ])
  })

  it('draws of a long group only the filled rows wherever it stands, and every row of it to who sees one field', () => {
    const where = arranged([general(box(1, ['group:trials']), box(2, ['group:ends']))])
    const marks = (...closed: readonly string[]): readonly unknown[] => {
      const seen = card(change(where, hidingFields({ asset: closed })))
      return [1, 2].map((n) => boxOf(seen, 'group', box(n, []).id).onlyFilled)
    }
    expect(marks()).toEqual([true, undefined])
    expect(marks('trials.outcome')).toEqual([true, undefined])
    // or the mark would tell of the fields that are closed
    expect(marks('trials.by_rule', 'trials.outcome')).toEqual([undefined, undefined])
  })

  it('gives a thing two names tell of to the narrower, whichever stands first', () => {
    const whole = box(1, ['group:ends'])
    const [row, cell] = [box(2, ['group:ends:s1']), box(3, ['s1.grade', 'places[1]'])]
    for (const boxes of [
      [whole, row, cell],
      [cell, whole, row],
    ]) {
      const seen = card(arranged([general(...boxes, box(4, ['places']))]))
      const inside = Object.fromEntries(boxesOn(seen).map((one) => [one.id, inBox(one)]))
      expect(inside).toMatchObject({
        [whole.id]: ['s2.batch', 's2.grade'],
        [row.id]: ['s1.batch', 's1.deep'],
        box_000000000004: ['places[0]', 'places[2]'],
      })
      expect(cellsOn(seen).filter((path) => path === 's1.grade')).toHaveLength(1)
    }
  })

  it('keeps what does not belong there by itself in the box of the rest, in the order of the table', () => {
    const rest = { ...REST, fields: ['job.note', 'extra', 's1.grade'] }
    const seen = card(
      arranged([
        { id: 'general', boxes: [rest, { ...CUSTOM, fields: ['mass'] }] },
        tab(1, [box(1, ['doc', 'job', 'twin', 'reason'], { label: named('Others') })]),
      ]),
    )
    expect(boxesOn(seen).find(({ id }) => id === 'rest')).toMatchObject({
      fields: [
        ...['asset_no', 'keeper', 'shade', 'extra', 'day', 'note', 'job.note', 's1.grade'].map(
          (path) => ({ path }),
        ),
      ],
    })
    expect(inBox(boxOf(seen, 'facts', 'custom'))).toEqual(['mass', 'bonus'])
  })

  it('takes no notice of a name that is not there', () => {
    const names = ['mass', 'gone', 'gone.name', 'group:gone', 'group:ends:s9', 'gone.asset']
    expect(
      card(arranged([general(box(1, names)), tab(1, [box(2, ['gone'])])], names.slice(1))),
    ).toEqual(card(arranged([general(box(1, ['mass']))])))
  })
})

describe('what is hidden or stands in a box that is off', () => {
  const HIDDEN = ['mass', 'doc', 'group:trials', 'letter.about', 'doc.title', 'places']
  const whole = card(CARDS)
  const { tabs } = readyOf(CARDS)
  const isHidden = (path: string): boolean =>
    /^(?:mass|doc|doc\.title|t\d\..*|letter\.about|places.*)$/u.test(path)
  /** The same names, out of their boxes or each in one that is off. */
  const without = tabs.map((one) => ({
    ...one,
    boxes: one.boxes.map((inside) => ({
      ...{ ...inside, fields: inside.fields.filter((name) => !HIDDEN.includes(name)) },
    })),
  }))
  const off = HIDDEN.map((name, n) => box(900 + n, [name], { off: true }))
  const WAYS: readonly (readonly [string, CardLayout])[] = [
    ['hidden', { tabs: without, hidden: HIDDEN }],
    ['in boxes that are off', { tabs: [...without, tab(900, off)], hidden: [] }],
  ]

  it.each(WAYS)('is nowhere on the card, and nothing comes in its place: %s', (_, layout) => {
    const seen = card(arrange(CARDS, layout))
    expect(cellsOn(seen)).toEqual(cellsOn(whole).filter((path) => !isHidden(path)))
    expect(listsOn(seen)).toEqual(listsOn(whole).filter((path) => !isHidden(path)))
    expect(whole.header.fields.map(({ path }) => path)).toEqual(['mass', 'doc.title'])
    expect(seen.header.fields).toEqual([])
    expect(inBox(boxOf(whole, 'links', 'own_links'))).toEqual([
      ...['doc', 'helpers', 'job', 'places', 'twin'],
    ])
    expect(inBox(boxOf(seen, 'links', 'own_links'))).toEqual(['helpers', 'job', 'twin'])
    expect(JSON.stringify(seen)).not.toMatch(
      /"(?:mass|doc|doc\.title|trials|group:trials|places|about|hidden|off)"|places\[/u,
    )
  })

  it('leaves the header empty rather than have what nobody chose in it', () => {
    const hidden = ['mass', 'doc.title']
    const none = card(arranged([general()], hidden))
    expect(none.header).toEqual({ fields: [] })
    // nor does a fifth come for one of the four that tell a record of its first table apart
    const view = { ...ASSET_CARD, header: [] }
    const plain = change(CARDS, { at: ['views', 'asset_card'], set: view })
    const four = card(plain).header.fields.map(({ path }) => path)
    const three = card(arrange(plain, { tabs: [general()], hidden: four.slice(0, 1) }))
    expect(four).toHaveLength(4)
    expect(three.header.fields.map(({ path }) => path)).toEqual(four.slice(1))
  })

  it('names a record without a number all the same', () => {
    const hidden = arrange(CARDS, { tabs: [general()], hidden: ['of'] }, 'slip')
    expect(card(hidden, 'slip').header.namedBy).toEqual(card(CARDS, 'slip').header.namedBy)
    expect(inBox(boxOf(card(hidden, 'slip'), 'links', 'own_links'))).toEqual(['by'])
  })

  it('closes the box of the rest with what is named nowhere, and not what was added in the project', () => {
    const closed = { id: 'general', boxes: [{ ...REST, off: true as const }, CUSTOM] }
    const seen = card(arranged([closed, tab(1, [box(1, ['mass'])])]))
    expect(cellsOn(seen).toSorted()).toEqual(['bonus', 'extra', 'mass'])
    // a value of a linked record is a name of its own: the link is closed, and it is not
    expect(seen.header.fields.map(({ path }) => path)).toEqual(['mass', 'doc.title'])
    expect(tabOf(seen, 'links')?.boxes.map(({ id }) => id)).not.toContain('own_links')
    expect(tabOf(seen, 'links')?.boxes.length).toBeGreaterThan(3)
  })

  it('is hidden also when a box still has its name', () => {
    const names = ['mass', 'letter.about', 'group:trials']
    const boxes = names.map((name, n) => box(1 + n, [name]))
    const seen = card(arranged([general(...boxes)], names))
    expect(seen).toEqual(card(arranged([general()], names)))
  })

  it('stands as it stood when the box is open again', () => {
    const inside = ['day', 'mass', 'gone']
    const open = card(arranged([general(box(1, inside), box(2, ['shade']))]))
    const boxes = [box(1, inside, { off: true }), box(2, ['shade'])]
    const closed = arranged([general(...boxes)])
    expect(cellsOn(card(closed))).not.toContain('day')
    const again = change(closed, {
      at: ['record_types', 'asset', 'card_layout', 'tabs', 0, 'boxes', 0, 'off'],
      remove: true,
    })
    expect(card(again)).toEqual(open)
  })

  it('is read with the record as before: the values and the rights are not those of the card', () => {
    const read = (definition: JsonObject): readonly string[] => {
      const reader = readerOf(accessTo(definition), 'asset')
      return reader === null ? [] : pastLinks(reader).toSorted()
    }
    for (const [, layout] of WAYS) expect(read(arrange(CARDS, layout))).toEqual(read(CARDS))
    // a value only the arrangement names is read as well, wherever it names it
    const more = [...read(CARDS), 'twin.mass'].toSorted()
    expect(read(arranged([general(box(1, ['twin.mass']))]))).toEqual(more)
    expect(read(arranged([general()], ['twin.mass']))).toEqual(more)
    const [is, was] = [WAYS[0]?.[1], null].map((layout) => {
      const { types, tables } = compileAccess(layout ? arrange(CARDS, layout) : CARDS)
      return { types, tables: [...tables.values()].map(({ columns }) => columns) }
    })
    expect(is).toEqual(was)
  })
})

// ----------------------------------------------------------------------------- drawn at random
/** Names of the plain fields and of the tables among them, and some nobody has. */
function namesOf(fields: readonly Field[]): {
  readonly facts: readonly string[]
  readonly tables: readonly string[]
} {
  const isTable = ({ holder, set }: Field): boolean => holder === 'asset' && set['many'] === true
  const linked = fields.filter(({ holder, set }) => !isGroup(holder) && set['to'] === 'asset')
  const facts = fields.flatMap((field) => {
    const { holder, name, set } = field
    if (isGroup(holder)) return ITEMS[holder].map((item) => `${item}.${name}`)
    if (holder !== 'asset' || isTable(field)) return []
    return [name, ...(set['to'] === 'job' ? [`${name}.j1`] : [])]
  })
  const groups = ['group:big', 'group:few', 'group:few:s1', 'group:few:s2', 'group:big:t3']
  const places = fields.flatMap(({ name, set }) =>
    set['slots'] === true ? [name, `${name}[1]`] : set['many'] === true ? [name] : [],
  )
  return {
    facts: [...facts, 'note', 'keeper', 'gone', 'gone.name'],
    tables: [
      ...[...groups, ...places.filter((name) => /^f/u.test(name)), 'group:gone', 'gone.f1'],
      ...linked.map(({ holder, name }) => `${holder}.${name}`),
    ],
  }
}

function layoutAt(next: Random, fields: readonly Field[]): CardLayout {
  const { facts, tables } = namesOf(fields)
  let names = shuffled(next, facts).filter(() => next() < 0.7)
  const some = (most: number): readonly string[] => {
    const taken = names.slice(0, Math.floor(next() * most))
    names = names.slice(taken.length)
    return taken
  }
  let n = 0
  const boxAt = (inside: readonly string[]): WrittenBox => {
    n += 1
    const label = next() < 0.5 ? { label: named(`box ${String(n)}`) } : {}
    return box(n, inside, { ...label, ...(next() < 0.2 ? { off: true } : {}) })
  }
  const own = shuffled(next, tables).filter(() => next() < 0.6)
  const boxes = shuffled(next, [
    ...own.slice(2).map((one) => boxAt([one])),
    ...Array.from({ length: 5 }, () => boxAt(some(5))),
  ])
  const open = [
    { ...REST, fields: some(3), ...(next() < 0.2 ? { off: true as const } : {}) },
    { ...CUSTOM, fields: some(3) },
  ]
  const cut = Math.floor(next() * boxes.length)
  const later = Map.groupBy(boxes.slice(cut), () => 1 + Math.floor(next() * 3))
  return {
    tabs: [
      { id: 'general', boxes: shuffled(next, [...boxes.slice(0, cut), ...open]) },
      ...[...later].map(([at, inside]) => tab(at, inside, { label: named(`tab ${String(at)}`) })),
    ],
    hidden: [...own.slice(0, 2), ...some(4)],
  }
}

/** The names that tell of a cell, the narrowest first. */
function namesFor(cell: string, fields: readonly Field[]): readonly string[] {
  const [item = '', part = ''] = cell.split('.')
  const group = fields.find(({ holder, name }) => isGroup(holder) && name === part)?.holder
  if (group !== undefined) return [cell, `group:${group}:${item}`, `group:${group}`]
  const [name = ''] = cell.split('[')
  return name === cell ? [cell] : [cell, name]
}

/** The box a cell stands in by the layout, worked out from the names alone; null: it is on no card. */
function boxFor(cell: string, layout: CardLayout, fields: readonly Field[]): WrittenBox | null {
  const boxes = layout.tabs.flatMap((one) => one.boxes)
  for (const name of namesFor(cell, fields)) {
    if (layout.hidden.includes(name)) return null
    const found = boxes.find((one) => one.fields.includes(name))
    if (found !== undefined) return found.off === true ? null : found
  }
  const [name = ''] = cell.split('[')
  const isAdded = fields.some((one) => one.name === name && one.set['custom'] === true)
  const home = boxes.find(({ id }) => id === (isAdded ? 'custom' : 'rest'))
  return home === undefined || home.off === true ? null : home
}

it('at random, each value stands once in the box that names it, or nowhere when that is closed', () => {
  const next = random(736)
  const count = { cells: 0, away: 0, moved: 0, lists: 0 }
  const OF_ROUND = /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u
  for (let round = 0; round < 120; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const layout = layoutAt(next, fields)
    const closed = fields.filter(() => next() < 0.25)
    const open = fields.filter((field) => !closed.includes(field))
    const seenBy = (some: readonly Field[]): JsonObject =>
      arrange(definitionWith(some, written), layout)
    const whole = change(seenBy(fields), hidingFields(inRole(closed)))
    const seen = typedCard(whole)
    // what is closed to the person was never written, letter by letter
    expect(seen, at).toEqual(typedCard(seenBy(open)))
    expect(typedCard(turned(whole) as JsonObject), `${at}, turned`).toEqual(seen)

    const places = shownOf(open).map((cell) => [cell, boxFor(cell, layout, fields)] as const)
    const expected = places.flatMap(([cell, home]) => (home === null ? [] : [cell]))
    const cells = cellsOn(seen).filter((path) => OF_ROUND.test(path))
    expect(cells.toSorted(), at).toEqual(expected.toSorted())
    expect(writesOn(seen).length, at).toBeLessThanOrEqual(cellsOn(seen).length)
    for (const [cell, home] of places) {
      if (home === null) continue
      const tabs = seen.tabs.filter(
        ({ id, boxes }) => id !== 'links' && boxes.some((one) => inBox(one).includes(cell)),
      )
      const tabId = layout.tabs.find(({ boxes }) => boxes.includes(home))?.id
      expect(
        tabs.map(({ id }) => id),
        `${at}, ${cell}`,
      ).toEqual([tabId])
      const inside = boxesOn(seen).find(({ id }) => id === home.id)
      if (home.id === 'rest' || home.id === 'custom') continue
      expect(inside === undefined ? [] : inBox(inside), `${at}, ${cell}`).toContain(cell)
      count.moved += 1
    }
    // plain fields stand as they are written
    for (const { id, fields: names } of layout.tabs.flatMap(({ boxes }) => boxes)) {
      const inside = boxesOn(seen).find((one) => one.id === id)
      if (inside?.kind !== 'facts' || id === 'rest' || id === 'custom') continue
      const paths = inBox(inside)
      expect(paths, `${at}, ${id}`).toEqual(names.filter((name) => paths.includes(name)))
    }
    // a list of linked records is in its box, among the links, or closed
    const away = [
      ...layout.hidden,
      ...layout.tabs.flatMap(({ boxes }) => boxes.flatMap((one) => (one.off ? one.fields : []))),
    ]
    const all = listsOn(
      typedCard(change(definitionWith(fields, written), hidingFields(inRole(closed)))),
    )
    expect(listsOn(seen), at).toEqual(all.filter((path) => !away.includes(path)))
    count.cells += cells.length
    count.away += places.length - expected.length
    count.lists += all.length
  }
  expect(count.cells).toBeGreaterThan(1000)
  expect(count.away).toBeGreaterThan(280)
  expect(count.moved).toBeGreaterThan(480)
  expect(count.lists).toBeGreaterThan(240)
})
