import { describe, expect, it } from 'vitest'
import { named } from '../test/fixtures.ts'
import type { CardDesign } from '../api/card-design-client.ts'
import { carriedDraft } from './card-carry.ts'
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
import { box, DESIGN, nth, saved, shape, tableBox } from './test-card-design.ts'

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
