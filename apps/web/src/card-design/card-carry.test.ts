import { describe, expect, it } from 'vitest'
import { named } from '../test/fixtures.ts'
import type { CardDesign } from '../api/card-design-client.ts'
import {
  withEdited,
  withName,
  withOff,
  withoutBox,
  withPlaced,
  withShifted,
  type Editing,
} from './box-draft.ts'
import { carriedDraft, type Carried } from './card-carry.ts'
import {
  draftOf,
  fieldsIn,
  isMoved,
  placesIn,
  withHidden,
  withMoved,
  withNew,
  type Arrangeable,
  type CardDraft,
  type Naming,
} from './card-draft.ts'
import {
  withoutTab,
  withTabEdited,
  withTabName,
  withTabPlaced,
  type TabEditing,
} from './tab-draft.ts'
import {
  box,
  DESIGN,
  MOTOR,
  nth,
  PAPERS,
  saved,
  shape,
  tableBox,
  TABS,
} from './test-card-design.ts'

// What was arranged on a card that has become another one meanwhile.

const [PLACE, MAKING] = [nth('box', 1), nth('box', 2)]
const START = draftOf(DESIGN)
const NOW = saved(DESIGN)
const now = (id: string): string => id.replace('_000', '_a1b')
const make = (names: readonly string[], part: Partial<Naming> = {}, draft = START): CardDraft =>
  withNew(DESIGN, draft, names, { tab: 'general', tabName: '', boxName: 'Ölçüler', ...part })
type Tab = CardDesign['tabs'][number]
const withTabs = (design: CardDesign, change: (tab: Tab) => Tab | null): CardDesign => ({
  ...design,
  tabs: design.tabs.flatMap((tab) => change(tab) ?? []),
})
const withBoxes = (
  design: CardDesign,
  change: (one: Tab['boxes'][number]) => Tab['boxes'][number] | null,
): CardDesign =>
  withTabs(design, (tab) => ({ ...tab, boxes: tab.boxes.flatMap((one) => change(one) ?? []) }))
/** Everything is where the other card has it, but for what the draft was to move. */
const carry = (
  draft: CardDraft,
  to: Arrangeable,
  was: Arrangeable = DESIGN,
): [unknown, readonly string[]] => {
  const { draft: next, lost } = carriedDraft(was, to, draft)
  expect([...placesIn(next).keys()].toSorted()).toEqual([...fieldsIn(to).keys()].toSorted())
  return [shape(next), lost.map(({ name }) => name)]
}
const keyOf = (draft: CardDraft, name: string): string | null | undefined =>
  placesIn(draft).get(name)

describe('a draft on a card that has become another one', () => {
  it('finds what has other ids now by its name and tab: two have arranged it for the first time', () => {
    const draft = withHidden(DESIGN, withMoved(DESIGN, make(['load']), ['speed'], MAKING), ['hall'])
    expect(carry(draft, NOW)).toEqual([
      [
        [
          'general',
          ...[`${now(PLACE)}: shaft floor`, `${now(MAKING)}: built maker speed`],
          ...[`${now(nth('box', 3))}: doors`, 'Ölçüler: load', 'rest: colour', 'custom: paint'],
        ],
        [now(nth('tab', 1)), `${now(nth('box', 4))}: checks`],
        'hidden: old_no hall',
      ],
      [],
    ])
  })

  it('does not take a number for the same box: there is one more before it by now', () => {
    const [general, checks] = DESIGN.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const more = [
      box(PLACE, 'Araya giren', ['key']),
      box(MAKING, 'Yeri', ['hall', 'shaft', 'floor']),
    ]
    const boxes = [
      ...more,
      box(nth('box', 5), 'Yapım', ['built', 'maker']),
      ...general.boxes.slice(2),
    ]
    const { draft } = carriedDraft(
      DESIGN,
      { ...DESIGN, tabs: [{ ...general, boxes }, checks] },
      withMoved(DESIGN, START, ['load'], MAKING),
    )
    expect(keyOf(draft, 'load')).toBe(nth('box', 5))
  })

  it('takes, of two tabs of one name, the one that holds the same', () => {
    const second = {
      id: nth('tab', 2),
      label: named('Kontrol'),
      boxes: [tableBox('box_two', 'rails')],
    }
    const two = { ...DESIGN, tabs: [...DESIGN.tabs, second] }
    const naming = { tab: second.id, tabName: '', boxName: 'Ölçüler' }
    const draft = withNew(two, draftOf(two), ['load'], naming)
    const next = carriedDraft(two, saved(two), draft).draft
    expect(next.tabs.map(({ boxes }) => boxes.some(({ name }) => name === 'Ölçüler'))).toEqual([
      ...[false, false, true],
    ])
  })

  it('finds a box by its id under another name, and in another tab', () => {
    const later = withTabs(
      withBoxes(NOW, (one) => (one.id === now(MAKING) ? null : one)),
      (tab) =>
        tab.id === 'general'
          ? tab
          : { ...tab, boxes: [box(now(MAKING), 'İmalat', ['built']), ...tab.boxes] },
    )
    const { draft, lost } = carriedDraft(
      NOW,
      later,
      withMoved(NOW, draftOf(NOW), ['load'], now(MAKING)),
    )
    expect([keyOf(draft, 'load'), lost]).toEqual([now(MAKING), []])
  })

  it('leaves a field where it is, and says so, where its box is gone', () => {
    const later = withBoxes(NOW, (one) => {
      if (one.id === now(MAKING)) return null
      return one.id === 'rest'
        ? box('rest', null, ['load', 'speed', 'built', 'maker', 'colour'])
        : one
    })
    const draft = withHidden(DESIGN, withMoved(DESIGN, START, ['load', 'old_no'], MAKING), ['hall'])
    const { draft: next, lost } = carriedDraft(DESIGN, later, draft)
    expect(lost.map(({ name }) => name)).toEqual(['load', 'old_no'])
    expect([keyOf(next, 'load'), keyOf(next, 'old_no'), keyOf(next, 'hall')]).toEqual([
      'rest',
      null,
      null,
    ])
  })

  it('lets go of what is not told any more, and leaves what has come where it is', () => {
    const [load] = [box('rest', null, ['speed', 'colour', 'new_one'])]
    const later = withBoxes(NOW, (one) => (one.id === 'rest' ? load : one))
    const { draft, lost } = carriedDraft(DESIGN, later, make(['load', 'speed']))
    expect([keyOf(draft, 'load'), keyOf(draft, 'new_one'), lost]).toEqual([undefined, 'rest', []])
    expect(draft.tabs[0]?.boxes.find(({ name }) => name === 'Ölçüler')?.fields).toEqual(['speed'])
    // with nothing left in it the box is not made
    expect(carriedDraft(DESIGN, later, make(['load'])).draft).toEqual(draftOf(later))
  })

  it('leaves alone what somebody else has moved', () => {
    const later = withBoxes(NOW, (one) => {
      if (one.id === 'rest') return box('rest', null, ['load', 'speed'])
      return one.id === now(PLACE) ? box(one.id, 'Yeri', ['colour', 'floor', 'hall', 'shaft']) : one
    })
    const { draft } = carriedDraft(DESIGN, later, make(['load']))
    expect(draft.tabs[0]?.boxes[0]?.fields).toEqual(['colour', 'floor', 'hall', 'shaft'])
  })

  it('puts them into the box of that name somebody else has made, and nothing into a table', () => {
    const withOne = (one: Tab['boxes'][number]): CardDesign =>
      withTabs(NOW, (tab) => (tab.id === 'general' ? { ...tab, boxes: [one, ...tab.boxes] } : tab))
    const theirs = carriedDraft(
      DESIGN,
      withOne(box('box_beef', 'ölçüler', ['key'])),
      make(['load']),
    )
    expect(keyOf(theirs.draft, 'load')).toBe('box_beef')
    const table = { ...tableBox('box_beef', 'beams'), label: { tr: 'Ölçüler' } }
    const other = carriedDraft(DESIGN, withOne(table), make(['load']))
    expect([keyOf(other.draft, 'load'), other.lost.map(({ name }) => name)]).toEqual([
      'rest',
      ['load'],
    ])
  })

  it('makes a new box in the first tab where its own is gone, and a new tab once more', () => {
    const later = withTabs(NOW, (tab) =>
      tab.id === 'general' ? { ...tab, boxes: [...tab.boxes, tableBox('box_f', 'checks')] } : null,
    )
    const inside = carriedDraft(DESIGN, later, make(['load'], { tab: nth('tab', 1) })).draft
    expect(inside.tabs.map(({ boxes }) => boxes.flatMap(({ name }) => name ?? []))).toEqual([
      ['Ölçüler'],
    ])
    const draft = make(['load'], { tab: null, tabName: 'Ölçü' })
    const beside = carriedDraft(DESIGN, later, draft).draft
    expect(beside.tabs.map(({ key }) => key)).toEqual(['general', draft.tabs[2]?.key])
    const key = draft.tabs[2]?.key ?? ''
    const twice = make(['speed'], { tab: key, boxName: 'Hız' }, draft)
    expect(carriedDraft(DESIGN, later, twice).draft.tabs[1]?.boxes).toHaveLength(2)
  })

  it('is nothing any more once it is there already, also what went to the end of its box', () => {
    const draft = withMoved(DESIGN, withMoved(DESIGN, START, ['hall'], PLACE), ['load'], PLACE)
    const later = withBoxes(NOW, (one) => {
      if (one.id === 'rest') return box('rest', null, ['speed', 'colour'])
      return one.id === now(PLACE) ? box(one.id, 'Yeri', ['shaft', 'floor', 'hall', 'load']) : one
    })
    expect(isMoved(later, carriedDraft(DESIGN, later, draft).draft)).toBe(false)
  })
})

describe('what was done to a box as a whole', () => {
  const [CHECKS, DOORS] = [nth('tab', 1), nth('box', 3)]
  const renamed = (name: string, draft = START): CardDraft => withName(draft, MAKING, name)
  const boxIn = (draft: CardDraft, key: string): CardDraft['tabs'][number]['boxes'][number] => {
    const found = draft.tabs.flatMap(({ boxes }) => boxes).find((one) => one.key === key)
    if (found === undefined) throw new Error(`no ${key}`)
    return found
  }
  /** Somebody else has hidden a field: it is another card, and the first one that was arranged. */
  const HIDDEN = {
    ...withBoxes(NOW, (one) => (one.id === 'rest' ? box('rest', null, ['load', 'speed']) : one)),
    hidden: [...DESIGN.hidden, ...(DESIGN.tabs[0]?.boxes[3]?.fields.slice(2) ?? [])],
  }
  const labels = (all: readonly { readonly label: unknown }[]): unknown =>
    all.map(({ label }) => label)

  it('goes over: its name, that it is closed, and where it stands; the rest is as they have it', () => {
    const mine = withPlaced(DESIGN, withOff(renamed('İmalat'), DOORS, true), MAKING, CHECKS, null)
    const { draft, lost, lostBoxes } = carriedDraft(
      DESIGN,
      HIDDEN,
      withShifted(DESIGN, mine, 'rest', -1),
    )
    expect([lost, lostBoxes]).toEqual([[], []])
    expect(shape(draft)).toEqual([
      [
        'general',
        `${now(PLACE)}: hall shaft floor`,
        'rest: load speed',
        `${now(DOORS)}: doors`,
        'custom: paint',
      ],
      [now(CHECKS), 'İmalat: built maker', `${now(nth('box', 4))}: checks`],
      'hidden: old_no colour',
    ])
    expect([DOORS, MAKING].map((key) => boxIn(draft, now(key)).isOff)).toEqual([true, false])
  })
  it('is removed there too, with what has come into it since', () => {
    const later = withBoxes(NOW, (one) =>
      one.id === now(MAKING) ? box(one.id, 'Yapım', ['built', 'maker', 'new_one']) : one,
    )
    const { draft } = carriedDraft(DESIGN, later, withoutBox(DESIGN, START, MAKING))
    expect(draft.tabs[0]?.boxes.map(({ key }) => key)).not.toContain(now(MAKING))
    expect(boxIn(draft, 'rest').fields.toSorted()).toEqual([
      ...['built', 'colour', 'load', 'maker', 'new_one', 'speed'],
    ])
  })
  it('leaves what was in it where somebody else has put it since, or has hidden it', () => {
    const later = {
      ...withBoxes(NOW, (one) => {
        if (one.id === now(MAKING)) return box(one.id, 'Yapım', ['new_one'])
        return one.id === now(PLACE)
          ? box(one.id, 'Yeri', ['hall', 'shaft', 'floor', 'maker'])
          : one
      }),
      hidden: [...DESIGN.hidden, ...(DESIGN.tabs[0]?.boxes[1]?.fields.slice(0, 1) ?? [])],
    }
    const mine = withoutBox(DESIGN, START, MAKING)
    const { draft, lost, lostBoxes } = carriedDraft(DESIGN, later, mine)
    expect(['built', 'maker', 'new_one'].map((name) => keyOf(draft, name))).toEqual([
      ...[null, now(PLACE), 'rest'],
    ])
    expect([lost, lostBoxes]).toEqual([[], []])
    // What they had put elsewhere themselves before that goes there.
    const own = withoutBox(DESIGN, withMoved(DESIGN, START, ['built', 'maker'], PLACE), MAKING)
    expect(keyOf(carriedDraft(DESIGN, later, own).draft, 'built')).toBe(now(PLACE))
    // An added column is no other: it would go to its own.
    const [paint] = DESIGN.tabs[0]?.boxes[4]?.fields ?? []
    if (paint === undefined) throw new Error('no paint')
    const from = withBoxes(NOW, (one) => {
      if (one.id === now(MAKING)) return { ...one, fields: [...one.fields, paint] }
      return one.id === 'custom' ? { ...one, fields: [] } : one
    })
    const hidden = {
      ...withBoxes(from, (one) =>
        one.id === now(MAKING) ? { ...one, fields: one.fields.slice(0, 2) } : one,
      ),
      hidden: [...DESIGN.hidden, paint],
    }
    const without = withoutBox(from, draftOf(from), now(MAKING))
    expect(keyOf(without, 'paint')).toBe('custom')
    expect(keyOf(carriedDraft(from, hidden, without).draft, 'paint')).toBeNull()
  })
  it('says of one they have removed that it is gone, or called otherwise, where the rest has not got all', () => {
    const later = withBoxes(NOW, (one) =>
      one.id === now(MAKING) ? { ...one, label: named('İmalat') } : one,
    )
    const mine = withoutBox(DESIGN, START, MAKING)
    const { draft, lostBoxes } = carriedDraft(DESIGN, later, mine)
    expect([keyOf(draft, 'built'), labels(lostBoxes)]).toEqual([now(MAKING), [named('Yapım')]])
    // Somebody else has removed it as well.
    const gone = withBoxes(HIDDEN, (one) => {
      if (one.id === now(MAKING)) return null
      return one.id === 'rest' ? box('rest', null, ['load', 'speed', 'built', 'maker']) : one
    })
    expect(carriedDraft(DESIGN, gone, mine).lostBoxes).toEqual([])
  })
  it('goes one up past another, and leaves that one where somebody else has put it since', () => {
    const mine = withShifted(DESIGN, START, MAKING, -1)
    const there = withTabs(NOW, (tab) => {
      const [place, ...others] = tab.boxes
      if (place === undefined) return tab
      return tab.id === 'general'
        ? { ...tab, boxes: others }
        : { ...tab, boxes: [...tab.boxes, box(now(PLACE), 'Yeri', ['hall', 'shaft', 'floor'])] }
    })
    const { draft } = carriedDraft(DESIGN, there, mine)
    expect(draft.tabs.map(({ boxes }) => boxes.map(({ key }) => key).slice(0, 2))).toEqual([
      [now(MAKING), now(DOORS)],
      [now(nth('box', 4)), now(PLACE)],
    ])
    const gone = withBoxes(NOW, (one) => {
      if (one.id === now(PLACE)) return null
      return one.id === 'rest'
        ? box('rest', null, ['load', 'speed', 'colour', 'hall', 'shaft', 'floor'])
        : one
    })
    expect(carriedDraft(DESIGN, gone, mine).lostBoxes).toEqual([])
  })
  it('a new one may be called what one was called that they have renamed, or put elsewhere', () => {
    const editing: Editing = {
      ...{ key: null, called: null, name: 'Yapım', tab: 'general', after: null, isOff: false },
      ...{ fields: ['load'], isTouched: true },
    }
    for (const first of [renamed('İmalat'), withPlaced(DESIGN, START, MAKING, CHECKS, null)]) {
      const mine = withEdited(DESIGN, first, editing).draft
      const { draft, lostBoxes } = carriedDraft(DESIGN, HIDDEN, mine)
      expect(draft.tabs[0]?.boxes[0]).toMatchObject({ id: null, name: 'Yapım', fields: ['load'] })
      expect([boxIn(draft, now(MAKING)).fields, lostBoxes]).toEqual([['built', 'maker'], []])
    }
  })
  it('stands under a new one it was put under, and new tabs stand as they have them', () => {
    const added = (draft: CardDraft, name: string, tab: string): CardDraft =>
      withEdited(DESIGN, draft, {
        ...{ key: null, called: null, name, tab, after: null, isOff: false },
        ...{ fields: [name === 'Bir' ? 'load' : 'speed'], isTouched: true },
      }).draft
    const one = added(withPlaced(DESIGN, START, DOORS, 'general', null), 'Bir', 'general')
    const names = ({ tabs }: CardDraft): unknown =>
      tabs.map(({ boxes }) => boxes.map(({ key, name }) => name ?? key))
    expect(names(carriedDraft(DESIGN, HIDDEN, one).draft)).toMatchObject([
      ['Bir', now(DOORS), now(PLACE), now(MAKING), 'rest', 'custom'],
      [now(nth('box', 4))],
    ])
    const first = make(['load'], { tab: null, tabName: 'İlk', boxName: 'Bir' })
    const both = make(['speed'], { tab: null, tabName: 'Son', boxName: 'İki' }, first)
    const last = withPlaced(DESIGN, both, DOORS, both.tabs[3]?.key ?? '', null)
    const under = withPlaced(
      DESIGN,
      last,
      both.tabs[3]?.boxes[0]?.key ?? '',
      last.tabs[3]?.key ?? '',
      null,
    )
    const { draft } = carriedDraft(DESIGN, HIDDEN, under)
    expect(draft.tabs.map(({ name }) => name)).toEqual([null, null, 'İlk', 'Son'])
    expect(names(draft)).toMatchObject([{}, {}, ['Bir'], ['İki', now(DOORS)]])
  })
  it('is told of where a new one meets one of its name that is not closed as it was', () => {
    const met = (isOff: boolean, off?: true): Carried => {
      const editing: Editing = {
        ...{ key: null, called: null, name: 'Ölçüler', tab: 'general', after: null, isOff },
        ...{ fields: ['load'], isTouched: true },
      }
      const later = withTabs(NOW, (tab) =>
        tab.id === 'general'
          ? { ...tab, boxes: [box('box_beef', 'Ölçüler', ['key'], off && { off }), ...tab.boxes] }
          : tab,
      )
      return carriedDraft(DESIGN, later, withEdited(DESIGN, START, editing).draft)
    }
    for (const { draft, lostBoxes } of [met(true), met(false, true)]) {
      expect(boxIn(draft, 'box_beef').fields).toEqual(['key', 'load'])
      expect(lostBoxes).toMatchObject([{ label: { name: 'Ölçüler' }, isMet: true }])
    }
    expect([met(false), met(true, true)].map(({ lostBoxes }) => lostBoxes)).toEqual([[], []])
  })
  it('a new one may be called what one was called that they have removed', () => {
    const editing: Editing = {
      ...{ key: null, called: null, name: 'Yapım', tab: 'general', after: PLACE, isOff: true },
      ...{ fields: ['load'], isTouched: true },
    }
    const mine = withEdited(DESIGN, withoutBox(DESIGN, START, MAKING), editing).draft
    const { draft } = carriedDraft(DESIGN, HIDDEN, mine)
    const made = draft.tabs[0]?.boxes[1]
    expect(made).toMatchObject({ id: null, name: 'Yapım', isOff: true, fields: ['load'] })
    expect(boxIn(draft, 'rest').fields).toEqual(['speed', 'built', 'maker'])
  })
  it('is told of where the box is gone, or cannot be called so any more', () => {
    const gone = withBoxes(HIDDEN, (one) => {
      if (one.id === now(MAKING)) return null
      return one.id === 'rest' ? box('rest', null, ['load', 'speed', 'built', 'maker']) : one
    })
    const lost = carriedDraft(DESIGN, gone, renamed('İmalat'))
    expect([labels(lost.lostBoxes), isMoved(gone, lost.draft)]).toEqual([[named('Yapım')], false])
    const same = withBoxes(HIDDEN, (one) =>
      one.id === now(PLACE) ? { ...one, label: named('İmalat') } : one,
    )
    const { draft, lostBoxes } = carriedDraft(DESIGN, same, renamed('İmalat'))
    expect([boxIn(draft, now(MAKING)).name, labels(lostBoxes)]).toEqual([null, [named('Yapım')]])
  })
  it('is no change where somebody else has called it so in every language', () => {
    const same = withBoxes(HIDDEN, (one) =>
      one.id === now(MAKING) ? { ...one, label: { tr: 'İmalat', en: 'İmalat' } } : one,
    )
    // It is found by what is called so before: by its id.
    const from = withBoxes(NOW, (one) => one)
    const { draft } = carriedDraft(from, same, withName(draftOf(from), now(MAKING), 'İmalat'))
    expect(isMoved(same, draft)).toBe(false)
  })
  it('is nothing any more once all of it is there: the answer was lost', () => {
    const mine = withPlaced(DESIGN, renamed('İmalat'), MAKING, CHECKS, null)
    const [general, checks] = NOW.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const made = box('box_beef', null, ['built', 'maker'])
    const later = {
      ...NOW,
      tabs: [
        { ...general, boxes: general.boxes.filter(({ id }) => id !== now(MAKING)) },
        { ...checks, boxes: [{ ...made, label: { tr: 'İmalat', en: 'İmalat' } }, ...checks.boxes] },
      ],
    }
    const { draft, lostBoxes } = carriedDraft(DESIGN, later, mine)
    expect([isMoved(later, draft), lostBoxes]).toEqual([false, []])
  })
  it('keeps a new one that nothing is in yet', () => {
    const editing: Editing = {
      ...{ key: null, called: null, name: 'Boş', tab: 'general', after: null, isOff: false },
      ...{ fields: [], isTouched: true },
    }
    const { draft } = carriedDraft(DESIGN, HIDDEN, withEdited(DESIGN, START, editing).draft)
    expect(draft.tabs[0]?.boxes[0]).toMatchObject({ name: 'Boş', fields: [] })
  })
})

describe('what was done to a tab', () => {
  const CHECKS = nth('tab', 1)
  const BEGIN = draftOf(TABS)
  /** Somebody else has hidden a field: it is another card. */
  const hiding = (design: CardDesign): CardDesign => ({
    ...withBoxes(design, (one) => (one.id === 'rest' ? box('rest', null, ['load', 'speed']) : one)),
    hidden: [...DESIGN.hidden, ...(DESIGN.tabs[0]?.boxes[3]?.fields.slice(2) ?? [])],
  })
  const LATER = hiding(saved(TABS))
  const names = ({ tabs }: CardDraft): unknown => tabs.map(({ key, name }) => name ?? key)
  const labels = (all: readonly { readonly label: unknown }[]): unknown =>
    all.map(({ label }) => label)
  const generalOf = (draft: CardDraft): unknown => draft.tabs[0]?.boxes.map(({ key }) => key)

  it('goes over: its name, and where it stands beside what somebody else has added', () => {
    const more = { id: 'tab_beef', label: named('Araya giren'), boxes: [box('b1', 'A', ['key'])] }
    const later = { ...LATER, tabs: LATER.tabs.toSpliced(2, 0, more) }
    const mine = withTabName(withTabPlaced(TABS, BEGIN, PAPERS, CHECKS), MOTOR, 'Makine')
    const { draft, lostTabs } = carriedDraft(TABS, later, mine)
    expect([names(draft), lostTabs]).toEqual([
      ['general', now(CHECKS), now(PAPERS), 'tab_beef', 'Makine'],
      [],
    ])
    expect(draft.tabs.map(({ isTaken }) => isTaken === true)).toEqual([
      ...[false, false, true, false, false],
    ])
    // Where somebody else has put another one, that stays.
    const theirs = { ...LATER, tabs: [0, 3, 1, 2].flatMap((n) => LATER.tabs[n] ?? []) }
    const { draft: both } = carriedDraft(TABS, theirs, withTabName(BEGIN, MOTOR, 'Makine'))
    expect(names(both)).toEqual(['general', now(PAPERS), now(CHECKS), 'Makine'])
  })
  it('a new one stands where they have put it', () => {
    const editing: TabEditing = {
      ...{ key: null, called: null, name: 'Yük', after: CHECKS, isTouched: true },
      ...{ first: { name: 'Ölçüler', fields: ['load'] }, from: { draft: BEGIN, chosen: [] } },
    }
    const mine = withTabEdited(TABS, BEGIN, editing).draft
    expect(names(carriedDraft(TABS, LATER, mine).draft)).toEqual([
      ...['general', now(CHECKS), 'Yük', now(MOTOR), now(PAPERS)],
    ])
    // It may be called what one was called that they have removed.
    const gone = withoutTab(BEGIN, MOTOR)
    const again = withTabEdited(TABS, gone, { ...editing, name: 'Motor' }).draft
    const { draft } = carriedDraft(TABS, LATER, again)
    expect(names(draft)).toEqual(['general', now(CHECKS), 'Motor', now(PAPERS)])
    expect(draft.tabs[2]).toMatchObject({
      id: null,
      boxes: [{ name: 'Ölçüler', fields: ['load'] }],
    })
  })
  it('is removed there too, with what has come into it since: all of it is in the first one', () => {
    const later = withTabs(LATER, (tab) =>
      tab.id === now(MOTOR)
        ? { ...tab, label: named('Makine'), boxes: [box('b1', 'Yağ', ['oil']), ...tab.boxes] }
        : tab,
    )
    const { draft, lost, lostBoxes, lostTabs } = carriedDraft(
      ...([LATER, hiding(later), withoutTab(draftOf(LATER), now(MOTOR))] as const),
    )
    expect(names(draft)).toEqual(['general', now(CHECKS), now(PAPERS)])
    expect(draft.tabs[0]?.boxes.slice(-3)).toMatchObject([
      ...[{ key: now(nth('box', 5)) }, { key: now(nth('box', 6)), isOff: true }, { key: 'b1' }],
    ])
    expect([lost, lostBoxes, lostTabs]).toEqual([[], [], []])
  })
  it('leaves a box of one they have removed where somebody else has put it since', () => {
    const [power, heat] = [now(nth('box', 5)), now(nth('box', 6))]
    const later = withTabs(LATER, (tab) => {
      if (tab.id === now(MOTOR)) return { ...tab, boxes: tab.boxes.slice(1) }
      return tab.id === now(PAPERS)
        ? { ...tab, boxes: [...tab.boxes, box(power, 'Güç', ['power', 'volts'])] }
        : tab
    })
    const { draft, lostBoxes, lostTabs } = carriedDraft(TABS, later, withoutTab(BEGIN, MOTOR))
    expect(names(draft)).toEqual(['general', now(CHECKS), now(PAPERS)])
    expect(draft.tabs[2]?.boxes.map(({ key }) => key)).toEqual([now(nth('box', 7)), power])
    expect(generalOf(draft)).toContain(heat)
    // Nobody had arranged the card before, so it is not found there: nothing of it is lost for that.
    expect([lostBoxes, lostTabs]).toEqual([[], []])
    // On a card that was arranged before it is found there, and stays there all the same.
    const mine = withoutTab(draftOf(LATER), now(MOTOR))
    const found = carriedDraft(LATER, { ...later, hidden: DESIGN.hidden }, mine)
    expect(found.draft.tabs[2]?.boxes.map(({ key }) => key)).toEqual([now(nth('box', 7)), power])
    expect([found.lostBoxes, found.lostTabs]).toEqual([[], []])
  })
  it('that both have removed is no loss: its boxes are found in the first one', () => {
    const [, , motor] = LATER.tabs
    const later = withTabs(LATER, (tab) => {
      if (tab.id === now(MOTOR)) return null
      return tab.id === 'general' ? { ...tab, boxes: [...tab.boxes, ...(motor?.boxes ?? [])] } : tab
    })
    const { draft, lost, lostBoxes, lostTabs } = carriedDraft(
      ...([TABS, later, withoutTab(BEGIN, MOTOR)] as const),
    )
    expect([lost, lostBoxes, lostTabs, isMoved(later, draft)]).toEqual([[], [], [], false])
    // And one they had named in it before is named there.
    const mine = withoutTab(withName(BEGIN, nth('box', 5), 'Elektrik'), MOTOR)
    const { draft: other } = carriedDraft(TABS, later, mine)
    expect(other.tabs[0]?.boxes.at(-2)).toMatchObject({ id: now(nth('box', 5)), name: 'Elektrik' })
  })
  it('is told of where somebody else has removed the tab: its name, or its place', () => {
    const later = withTabs(LATER, (tab) => {
      if (tab.id === now(PAPERS)) return null
      return tab.id === 'general'
        ? { ...tab, boxes: [...tab.boxes, box(now(nth('box', 7)), 'Rapor', ['report'])] }
        : tab
    })
    const [name, place] = [
      withTabName(BEGIN, PAPERS, 'Evrak'),
      withTabPlaced(TABS, BEGIN, PAPERS, 'general'),
    ]
    for (const mine of [name, place, withTabPlaced(TABS, name, PAPERS, 'general')]) {
      const { draft, lostBoxes, lostTabs } = carriedDraft(TABS, later, mine)
      expect([labels(lostTabs), lostBoxes]).toEqual([[named('Belge')], []])
      expect(isMoved(later, draft)).toBe(false)
    }
  })
  it('is told of where it cannot be called so any more: it keeps the name everybody knows', () => {
    const later = withTabs(LATER, (tab) =>
      tab.id === now(MOTOR) ? { ...tab, label: named('Evrak') } : tab,
    )
    const { draft, lostTabs } = carriedDraft(TABS, later, withTabName(BEGIN, PAPERS, 'Evrak'))
    expect([names(draft), labels(lostTabs)]).toEqual([
      [...['general', now(CHECKS), now(MOTOR), now(PAPERS)]],
      [named('Belge')],
    ])
    // Another one was to have the name that this one keeps now.
    const two = withTabName(withTabName(BEGIN, PAPERS, 'Evrak'), CHECKS, 'Belge')
    const both = carriedDraft(TABS, later, two)
    expect(names(both.draft)).toEqual(['general', now(CHECKS), now(MOTOR), now(PAPERS)])
    expect(labels(both.lostTabs)).toEqual([named('Belge'), named('Kontrol')])
  })
  it('says of one they have removed that it is still there, called otherwise, where nobody can tell', () => {
    const later = withTabs(LATER, (tab) =>
      tab.id === now(MOTOR) ? { ...tab, label: named('Makine') } : tab,
    )
    const { draft, lostBoxes, lostTabs } = carriedDraft(TABS, later, withoutTab(BEGIN, MOTOR))
    expect([labels(lostTabs), lostBoxes]).toEqual([[named('Motor')], []])
    expect(isMoved(later, draft)).toBe(false)
  })
  it('is nothing any more once all of it is there: the answer was lost', () => {
    const [general, checks, motor, papers] = saved(TABS).tabs
    if (!general || !checks || !motor || !papers) throw new Error('no tabs')
    const later = {
      ...saved(TABS),
      tabs: [
        { ...general, boxes: [...general.boxes, ...motor.boxes] },
        { ...papers, label: { tr: 'Evrak', en: 'Evrak' } },
        checks,
      ],
    }
    const mine = withTabPlaced(
      ...([
        TABS,
        withTabName(withoutTab(BEGIN, MOTOR), PAPERS, 'Evrak'),
        PAPERS,
        'general',
      ] as const),
    )
    const { draft, lostTabs } = carriedDraft(TABS, later, mine)
    expect([isMoved(later, draft), lostTabs]).toEqual([false, []])
    const other = withTabs(later, (tab) => (tab.id === papers.id ? papers : tab))
    expect(names(carriedDraft(TABS, other, mine).draft)).toEqual(['general', 'Evrak', checks.id])
  })
})
