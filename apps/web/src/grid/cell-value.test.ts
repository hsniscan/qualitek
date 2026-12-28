import { describe, expect, it } from 'vitest'
import { translator, type Locale } from '../messages.ts'
import { column, linked, tree, TREE_COLUMNS, TREES } from '../test/grid-fixtures.ts'
import { cellText, cellView, type CellContext, type CellView } from './cell-value.ts'
import type { GridColumn, GridRow } from './types.ts'

const context = (locale: Locale = 'tr'): CellContext => ({
  t: translator(locale),
  locale,
  lists: TREES.lists,
})
const treeColumn = (path: string): GridColumn => {
  const found = TREE_COLUMNS.find((one) => one.path === path)
  if (found === undefined) throw new Error(path)
  return found
}
const show = (row: GridRow, path: string, locale?: Locale): CellView =>
  cellView(row, treeColumn(path), context(locale))
const value = (text: string, more: object = {}): object => ({ kind: 'value', text, ...more })

describe('what a cell says', () => {
  it.each([
    ['tree_no', { tree_no: 'A7' }, 'A7', 'A7'],
    ['height', { height: 7.25 }, '7,25 m', '7.25 m'],
    ['height', { height: 12000 }, '12.000 m', '12,000 m'],
    ['height', { height: 0 }, '0 m', '0 m'],
    ['planted', { planted: '2026-12-03' }, '03.12.2026', '03 Dec 2026'],
    [
      'owner',
      { owner: { id: 'p1', name: 'Deneme Fidanlık' } },
      'Deneme Fidanlık',
      'Deneme Fidanlık',
    ],
    ['owner', { owner: { other: true } }, 'Başka taraftan bir kişi', 'Someone from another party'],
    ['species', { species: 'oak' }, 'Meşe', 'Oak'],
    ['species', { species: ['oak', 'pine'] }, 'Meşe, Çam', 'Oak, Pine'],
    // Taken out of the list later: what was written stays readable.
    ['species', { species: 'elm' }, 'elm', 'elm'],
    ['grove', {}, 'Koru 0', 'Koru 0'],
    ['grove.soil', {}, 'kum', 'kum'],
    ['prune.share', { care: { prune: { share: 10 } } }, '%10', '10%'],
    ['water.day', { care: { water: { day: '2026-01-31' } } }, '31.01.2026', '31 Jan 2026'],
    ['note', { note: true }, 'Evet', 'Yes'],
    ['note', { note: false }, 'Hayır', 'No'],
    ['note', { note: { from: 1, to: 2.5 } }, '1 ile 2,5 arası', '1 to 2.5'],
  ] as const)('%s %o', (path, values, tr, en) => {
    expect(show(tree(1, values), path)).toEqual(value(tr))
    expect(show(tree(1, values), path, 'en')).toEqual(value(en))
  })

  it.each([
    ['tree_no', { tree_no: null }],
    ['tree_no', { tree_no: '' }],
    ['species', { species: [] }],
    ['grove', { grove: null }],
    ['grove', { grove: { items: [], hasHidden: false } }],
    ['grove.soil', { grove: null }],
    ['prune.share', {}],
    ['prune.share', { care: { water: { share: 5 } } }],
    ['keepers[1].no', { keepers: null }],
    ['last', {}],
  ])('%s %o is empty', (path, values) => {
    expect(show(tree(1, values), path)).toEqual({ kind: 'empty' })
  })

  it('gives a result the tag of its colour, and an unknown colour none', () => {
    const good = tree(1, { care: { water: { result: 'good' } } })
    expect(show(good, 'water.result')).toEqual(value('Kabul', { tone: 'ok' }))
    const row = tree(1, { care: { water: { result: 'bad' } } })
    expect(show(row, 'water.result')).toEqual(value('Ret', { tone: 'error' }))
    const inColour = (color: string): CellView =>
      cellView(row, treeColumn('water.result'), {
        ...context(),
        lists: { results: [{ id: 'bad', label: { tr: 'Ret' }, color }] },
      })
    expect(inColour('blue')).toEqual(value('Ret', { tone: 'accent' }))
    expect(inColour('mor')).toEqual(value('Ret'))
  })

  it('does not mistake the name of something every object has for a value', () => {
    expect(cellView(tree(1), column('constructor', 'x'), context())).toEqual({ kind: 'empty' })
    expect(cellView(tree(1, { species: 'toString' }), treeColumn('species'), context())).toEqual(
      value('toString'),
    )
  })
})

describe('an empty value that says something', () => {
  const zones = {
    ...treeColumn('species'),
    ...{ path: 'zones', list: 'zones', emptyLabel: { tr: 'Hepsi', en: 'All' } },
  }
  const lists = {
    zones: [
      { id: 'n', label: { tr: 'Kuzey (K)', en: 'North (N)' }, short: { tr: 'K', en: 'N' } },
      { id: 's', label: { tr: 'Güney', en: 'South' } },
    ],
  }
  const at = (zone: unknown, locale: Locale = 'tr', closed: string[] = []): CellView =>
    cellView({ ...tree(1, { zones: zone }), closed }, zones, { ...context(locale), lists })

  it('is said, for a screen reader too', () => {
    expect(at(undefined)).toEqual({ kind: 'empty', says: 'Hepsi' })
    expect(at([], 'en')).toEqual({ kind: 'empty', says: 'All' })
    expect(cellText(at([]), context())).toBe('Hepsi')
  })

  it('is not said of a closed one: that would be another rule', () => {
    expect(at([], 'tr', ['zones'])).toEqual({ kind: 'closed' })
  })

  it('several options stand by their short names, one that stands alone by its own', () => {
    expect(at(['n', 's'])).toEqual(value('K, Güney'))
    expect(at(['n'])).toEqual(value('K'))
    expect(at('n')).toEqual(value('Kuzey (K)'))
  })
})

describe('the places of a link', () => {
  const keeper = (slot: number, no: string): object => ({
    slot,
    key: no,
    label: no,
    values: { no },
  })
  const keepers = { items: [keeper(3, 'B9'), keeper(0, 'B1')], hasHidden: true, hiddenSlots: [2] }
  const row = tree(1, { keepers })

  it('are found by their number, not by counting', () => {
    expect(show(row, 'keepers[0].no')).toEqual(value('B1'))
    expect(show(row, 'keepers[3].no')).toEqual(value('B9'))
  })

  it('that are empty and that are closed do not look alike', () => {
    expect(show(row, 'keepers[1].no')).toEqual({ kind: 'empty' })
    expect(show(row, 'keepers[2].no')).toEqual({ kind: 'closed' })
  })
})

describe('through links', () => {
  const hidden = { items: [], hasHidden: true }
  const through = (inside: unknown, hasHidden = false): unknown => ({
    items: [{ link: 'l', id: 'i', key: 'k', label: 'k', values: inside }],
    hasHidden,
  })
  const VALUES: readonly (readonly [string, unknown, string])[] = [
    ['text', 'kum', 'kum'],
    ['number', 5, '5'],
    ['date', '2026-12-03', '03.12.2026'],
    ['choice', 'oak', 'Meşe'],
    ['boolean', true, 'Evet'],
    ['computed', 7, '7'],
  ]

  it.each(VALUES)(
    'a %s behind a closed link is closed, on whichever step it is',
    (type, raw, text) => {
      const one = column('p.a', 'x', type, { list: 'species' })
      const two = column('p.q.a', 'x', type, { list: 'species' })
      const seen = (values: Readonly<Record<string, unknown>>, of: GridColumn): CellView =>
        cellView(tree(1, values), of, context())
      expect(seen({ p: hidden }, one)).toEqual({ kind: 'closed' })
      expect(seen({ p: hidden }, two)).toEqual({ kind: 'closed' })
      expect(seen({ p: through({ q: hidden }) }, two)).toEqual({ kind: 'closed' })
      expect(seen({ p: through({ q: through({ a: raw }) }) }, two)).toEqual(value(text))
      // Some of them seen, some not.
      expect(seen({ p: through({ a: raw }, true) }, one)).toEqual(value(text, { more: true }))
      expect(seen({ p: through({ q: through({ a: raw }) }, true) }, two)).toEqual(
        value(text, { more: true }),
      )
      expect(seen({ p: through({ a: null }) }, one)).toEqual({ kind: 'empty' })
    },
  )

  it('a choice in a closed place is closed', () => {
    const row = tree(1, { keepers: { items: [], hasHidden: true, hiddenSlots: [1] } })
    const kind = (place: number): string =>
      cellView(row, column(`keepers[${String(place)}].kind`, 'x', 'choice'), context()).kind
    expect([kind(0), kind(1)]).toEqual(['empty', 'closed'])
  })
})

describe('a value of a form that is not known here', () => {
  it.each([
    ['table', [{ row: 'a' }, { row: 'b' }], '2 satır'],
    ['range', { from: 'a', to: 'b' }, 'Burada gösterilemiyor'],
    ['something', { what: 1 }, 'Burada gösterilemiyor'],
  ])('%s is not taken for an empty one', (type, raw, text) => {
    expect(cellView(tree(1, { note: raw }), column('note', 'x', type), context())).toEqual(
      value(text),
    )
  })

  it('an empty table is empty', () => {
    const view = cellView(tree(1, { note: [] }), column('note', 'x', 'table'), context())
    expect(view).toEqual({ kind: 'empty' })
  })

  it('a text that looks like a day is left as it was typed', () => {
    const day = (type: string): CellView =>
      cellView(tree(1, { note: '2026-12-03' }), column('note', 'x', type), context())
    expect(day('text')).toEqual(value('2026-12-03'))
    expect(day('date')).toEqual(value('03.12.2026'))
    expect(day('computed')).toEqual(value('03.12.2026'))
  })
})

describe('what this person may not see', () => {
  const closed = (...paths: readonly string[]): GridRow => ({ ...tree(1), closed: paths })

  it('is closed in this row, also where the value is empty', () => {
    expect(show(closed('tree_no'), 'tree_no')).toEqual({ kind: 'closed' })
    expect(show(closed('last'), 'last')).toEqual({ kind: 'closed' })
    expect(show(closed('last'), 'tree_no').kind).toBe('value')
  })

  // A role names the field of a group once, for all its items.
  it('is closed in every item of a group, and with a link everything read through it', () => {
    for (const path of ['prune.share', 'water.share']) {
      expect(show(closed('care.share'), path), path).toEqual({ kind: 'closed' })
      expect(show(closed('care'), path), path).toEqual({ kind: 'closed' })
    }
    expect(show(closed('care.share'), 'water.day')).toEqual({ kind: 'empty' })
    for (const path of ['grove', 'grove.soil']) {
      expect(show(closed('grove'), path), path).toEqual({ kind: 'closed' })
    }
    expect(show(closed('keepers'), 'keepers[1].no')).toEqual({ kind: 'closed' })
  })

  it('is said beside what they do see', () => {
    const some = tree(1, { grove: { ...(linked('Koru 3') as object), hasHidden: true } })
    expect(show(some, 'grove')).toEqual(value('Koru 3', { more: true }))
    const none = tree(1, { grove: { items: [], hasHidden: true } })
    expect(show(none, 'grove')).toEqual({ kind: 'closed' })
    expect(show(none, 'grove.soil')).toEqual({ kind: 'closed' })
  })

  it('is told in words, unlike an empty cell', () => {
    const c = context()
    expect(cellText({ kind: 'empty' }, c)).toBeNull()
    expect(cellText({ kind: 'closed' }, c)).toBe('Görmeye yetkiniz yok')
    expect(cellText({ kind: 'value', text: 'Koru 3', more: true }, c)).toBe(
      'Koru 3, ayrıca görmeye yetkiniz olmayan kayıt var',
    )
  })
})
