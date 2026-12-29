// What the page says before another arrangement of a card is saved (decision 0032, 7c: D8): what is done, each thing in its
// own list, and nothing of what whoever arranges it does not see (D5).
import { describe, expect, it } from 'vitest'
import type { ArrangeCardEffect } from '../../src/index.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  arranger,
  boxAt,
  boxWith,
  closing,
  edited,
  hide,
  id,
  layoutIn,
  put,
  removeBox,
  SOUND,
  take,
  without,
  WRITTEN,
} from './arrange-card-fixture.ts'
import type { DraftCard } from './arrange-card-fixture.ts'
import { arrange, box, general, tab } from './layout-fixture.ts'

const NOTHING = {
  tabs: { added: [], removed: [], renamed: [], moved: [] },
  boxes: { added: [], removed: [], renamed: [], moved: [], closed: [], opened: [] },
  fields: { moved: [], hidden: [], shown: [] },
  withoutColumn: [],
}
const effectOf = (edit: (draft: DraftCard) => void, definition = WRITTEN): ArrangeCardEffect =>
  edited(definition, edit).effect
/** The lists something is in. */
const said = ({ tabs, boxes, fields, withoutColumn }: ArrangeCardEffect): unknown =>
  Object.fromEntries(
    Object.entries({ tabs, boxes, fields })
      .flatMap(([of, lists]) =>
        Object.entries(lists).map(([name, list]) => [`${of}.${name}`, list as readonly unknown[]]),
      )
      .concat([['withoutColumn', withoutColumn]])
      .filter(([, list]) => (list?.length ?? 0) > 0),
  )

const GENERAL = { id: 'general', label: null }
const SIZE = { id: id('box', 1), label: named('Size'), tab: GENERAL }
const LOOK = { id: id('box', 2), label: named('Look'), tab: GENERAL }
const REST = { id: 'rest', label: null, tab: GENERAL }
const CHECKS = { id: id('tab', 1), label: named('Checks') }
const TITLES = { id: id('box', 4), label: named('Titles'), tab: CHECKS }
const TABLES = { id: id('tab', 3), label: named('Tables') }
const both = (label: string): object => ({ tr: label, en: label })
const field = (name: string): object => ({ name, label: named(name) })

describe('what is done to fields', () => {
  it('is one moved, by where it was and where it is; also within its box', () => {
    const effect = effectOf((draft) => {
      put(draft, id('box', 2), 'day')
    })
    expect(effect).toEqual({
      ...{ ...NOTHING, kind: 'arrange_card', label: named('asset') },
      fields: { ...NOTHING.fields, moved: [{ ...field('day'), from: SIZE, to: LOOK }] },
    })
    const inside = effectOf((draft) => {
      put(draft, id('box', 1), 'day')
    })
    expect(said(inside)).toEqual({ 'fields.moved': [{ ...field('day'), from: SIZE, to: SIZE }] })
  })

  it('is one hidden, one shown again, and those that are in no table then', () => {
    const effect = effectOf((draft) => {
      hide(draft, 'mass', 'note', 'doc.title', 'day')
      put(draft, id('box', 1), 'twin')
    })
    const title = { name: 'doc.title', label: { tr: 'doc tr, title tr', en: 'doc en, title en' } }
    expect(said(effect)).toEqual({
      'fields.hidden': [field('mass'), field('note'), title, field('day')],
      'fields.shown': [{ ...field('twin'), to: SIZE }],
      // 'mass' is a column of the one, 'note' and 'day' of no table of the menu
      withoutColumn: [field('note'), title, field('day')],
    })
  })
})

describe('what is done to boxes', () => {
  it('is a new one with what it took, one that is gone with what it had', () => {
    const effect = effectOf((draft) => {
      put(draft, 'rest', ...removeBox(draft, id('box', 4)))
      draft.tabs[0]?.boxes.unshift({ id: null, label: 'New', fields: take(draft, 'mass') })
    })
    const added = { id: 'box_f00000000001', label: both('New'), tab: GENERAL }
    expect(said(effect)).toEqual({
      'boxes.added': [added],
      'boxes.removed': [TITLES],
      'fields.moved': [
        { ...field('mass'), from: LOOK, to: added },
        { ...field('asset_no'), from: TITLES, to: REST },
        expect.objectContaining({ name: 'doc.title', from: TITLES, to: REST }),
      ],
    })
  })

  it('is another name, another place in its tab, and another tab', () => {
    const effect = effectOf((draft) => {
      boxWith(draft, 'mass').label = 'Outside'
      const [first, checks] = draft.tabs
      first?.boxes.unshift(...first.boxes.splice(1, 1))
      checks?.boxes.push(...(draft.tabs[3]?.boxes.splice(3, 1) ?? []))
    })
    const outside = { ...LOOK, label: both('Outside') }
    expect(said(effect)).toEqual({
      'boxes.renamed': [{ ...outside, was: named('Look') }],
      'boxes.moved': [
        { ...SIZE, from: GENERAL, after: outside },
        { id: id('box', 9), label: named('log'), tab: CHECKS, from: TABLES, after: TITLES },
      ],
    })
  })

  it('is one closed, with what is in no table, and one that is open again', () => {
    const closed = edited(WRITTEN, (draft) => {
      boxAt(draft, id('box', 1)).off = true
      boxWith(draft, 'group:trials').off = true
      boxWith(draft, 'group:ends').off = true
      boxWith(draft, 'letter.about').off = true
    })
    const trials = { name: 'group:trials', label: named('trials') }
    expect(said(closed.effect)).toMatchObject({
      'boxes.closed': [
        SIZE,
        { label: named('ends') },
        { id: id('box', 5) },
        { label: named('trials') },
      ],
      // a list of linked records is no column at all; of the trials a value stands in a table
      withoutColumn: [field('day'), field('note'), { name: 'group:ends', label: named('ends') }],
    })
    expect(JSON.stringify(closed.effect.withoutColumn)).not.toContain(trials.name)
    const effect = effectOf((draft) => {
      delete boxAt(draft, id('box', 1)).off
      put(draft, id('box', 2), 'day')
      put(draft, id('box', 1), 'asset_no')
    }, closed.definition)
    expect(said(effect)).toMatchObject({ 'boxes.opened': [SIZE] })
    expect(effect.withoutColumn).toEqual([])
  })

  it('counts a field that is moved into a closed one as off the card', () => {
    const start = change(WRITTEN, {
      at: ['record_types', 'asset', 'card_layout', 'tabs', 0, 'boxes', 1, 'off'],
      set: true,
    })
    const effect = effectOf((draft) => {
      put(draft, id('box', 2), 'day')
    }, start)
    expect(effect.withoutColumn).toEqual([field('day')])
    // the page says that it is on nobody's card there
    expect(effect.fields.moved).toMatchObject([{ name: 'day', to: { ...LOOK, off: true } }])
    expect(effect.fields.moved[0]?.from).not.toHaveProperty('off')
    // what was off the card before is told of when it is hidden, and not for being there
    const hidden = effectOf((draft) => {
      hide(draft, 'reason')
      put(draft, id('box', 2), 'job')
    }, start)
    expect(hidden.withoutColumn).toEqual([field('job'), field('reason')])
  })
})

describe('what is done to tabs', () => {
  it('is a new one, one that is gone, another name and another place', () => {
    const effect = effectOf((draft) => {
      const [first, checks, letters, tables] = draft.tabs
      if (!first || !checks || !letters || !tables) throw new Error('no tabs')
      tables.label = 'Lists'
      first.boxes.push(...checks.boxes)
      const added = {
        ...{ id: null, label: 'Mine' },
        boxes: [{ id: null, label: 'In it', fields: take(draft, 'mass') }],
      }
      draft.tabs = [first, tables, letters, added]
    })
    const mine = { id: 'tab_f00000000002', label: both('Mine') }
    const lists = { id: TABLES.id, label: both('Lists') }
    expect(effect.tabs).toEqual({
      ...{ added: [mine], removed: [CHECKS] },
      renamed: [{ ...lists, was: named('Tables') }],
      moved: [
        {
          id: id('tab', 2),
          label: { tr: 'letter tr, about tr', en: 'letter en, about en' },
          after: lists,
        },
      ],
    })
    expect(effect.boxes.added).toEqual([
      { id: 'box_f00000000001', label: both('In it'), tab: mine },
    ])
    expect(effect.boxes.moved.map(({ from, tab: to }) => [from.id, to.id])).toEqual([
      ...[
        [CHECKS.id, 'general'],
        [CHECKS.id, 'general'],
      ],
    ])
  })
})

it('names what there was by the design, and what is written for the first time by the id it got', () => {
  const { effect, definition } = edited(SOUND, (draft) => {
    put(draft, 'rest', ...removeBox(draft, id('box', 1)))
    boxWith(draft, 'day').off = true
  })
  expect(effect.boxes.removed.map((one) => one.id)).toEqual([id('box', 1)])
  const closed = effect.boxes.closed[0]?.id
  expect(closed).toMatch(/^box_f/u)
  const written = layoutIn(definition).tabs.flatMap(({ boxes }) => boxes)
  expect(written.find((one) => one.id === closed)?.fields).toContain('day')
})

it('says nothing of what is closed to whoever arranges it, though it goes with what they do', () => {
  const definition = without('note', 'shade', 'doc', 'ends')
  const { effect } = edited(
    definition,
    (draft) => {
      const [first, checks, ...others] = draft.tabs
      first?.boxes.push(...(checks?.boxes ?? []))
      draft.tabs = [...(first ? [first] : []), ...others]
      put(draft, 'rest', ...removeBox(draft, id('box', 1)))
      put(draft, id('box', 2), 'job')
      boxWith(draft, 'mass').off = true
    },
    arranger(definition),
  )
  expect(effect.fields.moved.map(({ name }) => name)).toEqual(['job', 'day'])
  expect(effect.withoutColumn.map(({ name }) => name)).toEqual(['job'])
  expect(JSON.stringify(effect)).not.toMatch(/note|shade|doc|ends|gone|total/u)
})

it('says of a table only by what they see of it whether a table of the module has it', () => {
  // the one value of the trials that is a column is closed to them
  const start = arrange(SOUND, {
    tabs: [general(), tab(1, [box(1, ['group:trials'])])],
    hidden: [],
  })
  for (const [closed, found] of [
    [['nothing'], []],
    [['trials.by_rule'], ['group:trials']],
  ] as const) {
    const definition = closed[0] === 'nothing' ? start : closing(start, { asset: closed })
    const { effect } = edited(
      definition,
      (draft) => {
        boxWith(draft, 'group:trials').off = true
      },
      closed[0] === 'nothing' ? undefined : arranger(definition),
    )
    expect(effect.withoutColumn.map(({ name }) => name)).toEqual(found)
  }
})
