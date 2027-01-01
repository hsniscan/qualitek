import { describe, expect, it } from 'vitest'
import { translator } from '../messages.ts'
import {
  boxesToDraw,
  fieldLabel,
  heldIn,
  nameByLinks,
  openTab,
  tabCount,
  withMore,
} from './card-lines.ts'
import { linksOf } from './card-links.ts'
import { viewOf } from './card-value.ts'
import { cardEn, cardTr } from './messages-card.ts'
import { both } from '../test/grid-fixtures.ts'
import {
  CARE,
  cell,
  fieldOf,
  GENERAL,
  GROVE_CARD,
  linkedGroup,
  linkedOf,
  linkTo,
  SIDES,
  TREE_CARD,
  treeRecord,
} from './test-card.ts'

// What of a card is drawn on one record, and what is counted (decision 0032, sections 1 and 2).

const tabOf = (id: string): (typeof TREE_CARD.tabs)[number] => {
  const found = TREE_CARD.tabs.find((tab) => tab.id === id)
  if (found === undefined) throw new Error(`no tab ${id}`)
  return found
}
const care = tabOf('group:care')
const drawnCare = (...of: Parameters<typeof treeRecord>): unknown => {
  const record = treeRecord(...of)
  const [box] = boxesToDraw(care, record, record.unmet)
  if (box?.kind !== 'group' || !('isClosed' in box)) throw new Error('no group')
  return { rows: box.rows.map(({ item }) => item), isClosed: box.isClosed }
}

describe('a group that is a tab', () => {
  it('has only the rows with something in them; what the program writes beside does not count', () => {
    expect(drawnCare('1')).toEqual({ rows: ['prune'], isClosed: false })
    const onlyRule = { prune: { share: 0, rule: 'kural-9', report: cell(), damage: null } }
    expect(drawnCare('1', { care: onlyRule })).toEqual({ rows: [], isClosed: false })
  })

  it('is not empty where it is closed on this record, and says so', () => {
    expect(drawnCare('1', { care: undefined }, { closed: ['care'] })).toEqual({
      ...{ rows: [], isClosed: true },
    })
    const zero = { prune: { share: 0, rule: 'x' } }
    expect(drawnCare('1', { care: zero }, { closed: ['care.report'] })).toMatchObject({
      isClosed: true,
    })
    // what the program writes beside the values tells of none
    expect(drawnCare('1', { care: zero }, { closed: ['care.rule'] })).toMatchObject({
      isClosed: false,
    })
  })

  it('has a row also where only a text of an upload stands in it, which is no value', () => {
    expect(drawnCare('1', { care: {} }, { texts: { 'feed.share': 'yarım' } })).toEqual({
      ...{ rows: ['feed'], isClosed: false },
    })
  })

  it('leaves out a column whose condition holds in none of its rows', () => {
    const record = treeRecord('1', {}, { unmet: ['prune.damage'] })
    const [box] = boxesToDraw(care, record, record.unmet)
    expect(box).toMatchObject({
      columns: [{ path: 'share' }, { path: 'rule' }, { path: 'report' }],
    })
  })
})

describe('the boxes of a tab', () => {
  const ids = (unmet: readonly string[]): readonly string[] =>
    boxesToDraw(GENERAL, treeRecord('1', {}, { unmet: [...unmet] }), unmet).map(({ id }) => id)

  it('are left out when no field of them holds, whatever kind they are', () => {
    expect(ids([])).toHaveLength(7)
    expect(ids(['felled_why'])).not.toContain('custom')
    expect(ids(['keepers'])).not.toContain('places:keepers')
    expect(ids(['rings'])).not.toContain('rows:rings')
    expect(ids(['rings.width'])).not.toContain('rows:rings')
    expect(ids(['birds'])).not.toContain('links:birds')
    expect(ids(['north.bark', 'north.moss', 'south.bark'])).not.toContain('group:sides')
  })

  it('lose only the fields that do not hold', () => {
    const [parents] = boxesToDraw(GENERAL, treeRecord('1'), ['graft_of'])
    expect(parents).toMatchObject({ fields: [{ path: 'grove' }, { path: 'owner' }] })
  })

  it('stand before the record is read, but for the rows nobody knows yet', () => {
    expect(boxesToDraw(GENERAL, null, []).map(({ id }) => id)).toEqual(ids([]))
    expect(boxesToDraw(care, null, [])).toMatchObject([{ rows: [], isClosed: false }])
  })
})

describe('the number beside a tab', () => {
  const record = treeRecord('1')
  it('is that of the rows that are drawn', () => {
    expect(tabCount(care, record, null)).toEqual({ n: 1, isMore: false })
    expect(tabCount(care, treeRecord('1', { care: {} }), null)).toBeNull()
    expect(tabCount(care, null, null)).toBe('coming')
  })

  it('is what the server has counted of a list, with a sign that there are more', () => {
    const nests = tabOf('linked:nest.tree')
    expect(tabCount(nests, record, null)).toBe('coming')
    expect(tabCount(nests, record, 'failed')).toBeNull()
    expect(tabCount(nests, record, [])).toBeNull()
    const many = linkedGroup('nest', 'tree', ['a'], { count: 1000, isMore: true })
    expect(tabCount(nests, record, [many])).toEqual({ n: 1000, isMore: true })
  })

  it('is, of the links, those of the record and those to it together; each record once in a field', () => {
    const linked = [linkedGroup('tree', 'graft_of', ['a', 'b']), linkedGroup('nest', 'tree', ['c'])]
    // the grove, the keeper who stands at two places, and the two grafts; the nest has a tab of its own
    expect(tabCount(tabOf('links'), record, linked)).toEqual({ n: 4, isMore: false })
    const unmet = treeRecord('1', {}, { unmet: ['keepers'] })
    expect(tabCount(tabOf('links'), unmet, linked)).toEqual({ n: 3, isMore: false })
  })

  it('is, of a tab the project has arranged, that of all its filled rows and lists together', () => {
    const [nest] = tabOf('linked:nest.tree').boxes
    if (nest === undefined) throw new Error('no nests')
    const own = { id: 'tab_1', label: both('Bakım ve yuva') }
    const linked = [linkedGroup('nest', 'tree', ['a', 'b'])]
    const mixed = { ...own, boxes: [...GENERAL.boxes, CARE, nest] }
    expect(tabCount(mixed, record, linked)).toEqual({ n: 3, isMore: false })
    expect(tabCount(mixed, record, null)).toBe('coming')
    expect(tabCount({ ...own, boxes: GENERAL.boxes }, record, linked)).toBeNull()
    // the first tab has everything else in it
    expect(tabCount({ ...mixed, id: 'general', label: null }, record, linked)).toBeNull()
  })

  it('is not there where nothing is counted', () => {
    expect(tabCount(GENERAL, record, [])).toBeNull()
    expect(tabCount(tabOf('history'), record, [])).toBeNull()
  })
})

it('opens the first tab where the chosen one is not there', () => {
  expect(openTab(TREE_CARD, 'group:care')?.id).toBe('group:care')
  expect(openTab(GROVE_CARD, 'group:care')?.id).toBe('general')
})

it('names a record without a number by the first of its links that is there', () => {
  const values = { hill: cell(), valley: cell(linkTo('v', 'V-7')) }
  expect(nameByLinks(GROVE_CARD, { ...treeRecord('g'), values })).toBe('V-7')
  expect(nameByLinks(GROVE_CARD, { ...treeRecord('g'), values: {} })).toBeNull()
})

it('knows the name of a field of the record', () => {
  expect(fieldLabel(TREE_CARD, 'graft_of')).toMatchObject({ tr: 'Aşısı' })
  expect(fieldLabel(TREE_CARD, 'nobody')).toBeNull()
})

it('puts what was read further after what is there, each record once', () => {
  const all = [linkedGroup('nest', 'tree', ['a', 'b'], { count: 3, hasMore: true })]
  const more = linkedOf(linkedGroup('nest', 'tree', ['b', 'c']))
  expect(withMore(all, more)).toMatchObject([
    { count: 3, hasMore: false, records: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
  ])
})

describe('links', () => {
  it('are found at a place, in a group and behind another link', () => {
    const values = {
      ...treeRecord('1').values,
      care: { prune: { report: cell(linkTo('r', 'R-1')) } },
      grove: cell(linkTo('g', 'K1', { values: { hill: cell(linkTo('h', 'T-1')) } })),
    }
    const names = (path: string): readonly (string | null)[] =>
      linksOf({ values }, path).found.map(({ name }) => name)
    expect(names('keepers[2]')).toEqual(['B-1'])
    expect(names('keepers[1]')).toEqual([])
    expect(names('keepers')).toEqual(['B-1'])
    expect(names('prune.report')).toEqual(['R-1'])
    expect(names('grove.hill')).toEqual(['T-1'])
  })

  it('tell of those that are not seen, at the place they stand', () => {
    const keepers = { items: [], hasHidden: true, hiddenSlots: [1] }
    expect(linksOf({ values: { keepers } }, 'keepers[1]').hasHidden).toBe(true)
    expect(linksOf({ values: { keepers } }, 'keepers[0]').hasHidden).toBe(false)
  })
})

describe('a value', () => {
  const context = { t: translator('tr'), locale: 'tr', lists: {} } as const
  it('of a group is found by its item alone, and closed is not empty', () => {
    const field = fieldOf('north.bark', 'Kabuk')
    expect(viewOf(treeRecord('1'), field, context)).toEqual({ kind: 'value', text: 'kalın' })
    const closed = treeRecord('1', { sides: undefined }, { closed: ['sides.bark'] })
    delete closed.values['sides']
    expect(viewOf(closed, field, context)).toEqual({ kind: 'closed' })
    expect(viewOf(closed, field, context, 'sides')).toEqual({ kind: 'closed' })
  })
})

describe('what stays of a folded box', () => {
  const WRITE = { write: { field: 'x', required: false } }
  const facts = {
    ...{ kind: 'facts' as const, id: 'rest', label: null },
    fields: [fieldOf('kind', 'Tür', 'text', WRITE), fieldOf('note', 'Açıklama')],
  }

  it('is what waits for the person, and only where it is written', () => {
    expect(heldIn(facts, new Set())).toBeNull()
    // it stands here only to be read
    expect(heldIn(facts, new Set(['note']))).toBeNull()
    expect(heldIn(facts, new Set(['kind', 'note']))).toEqual({
      ...facts,
      fields: facts.fields.slice(0, 1),
    })
    const [box] = boxesToDraw(tabOf('links'), treeRecord('1'), [])
    expect(box === undefined ? null : heldIn(box, new Set(['grove']))).toBeNull()
  })

  it('is the single cell of a group, and not all that cross in it', () => {
    const [north, south] = SIDES.rows
    const columns = SIDES.columns.map((column) => ({ ...column, ...WRITE }))
    const box = { ...SIDES, columns, isClosed: false }
    expect(heldIn(box, new Set(['north.moss']))).toEqual({
      ...{ ...box, columns: columns.slice(1) },
      rows: [{ ...north, without: ['bark'] }],
    })
    expect(heldIn(box, new Set(['north.moss', 'south.bark']))).toEqual({
      ...box,
      rows: [
        { ...north, without: ['bark'] },
        { ...south, without: ['moss'] },
      ],
    })
  })
})

it('has every text in both languages, with the same places in them', () => {
  const places = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).sort()
  expect(Object.keys(cardEn).sort()).toEqual(Object.keys(cardTr).sort())
  for (const [key, text] of Object.entries(cardTr)) {
    expect(text.trim()).not.toBe('')
    expect(places(cardEn[key as keyof typeof cardEn]), key).toEqual(places(text))
  }
  expect(CARE.onlyFilled).toBe(true)
})
