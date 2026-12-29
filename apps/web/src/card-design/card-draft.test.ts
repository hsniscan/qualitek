import { describe, expect, it } from 'vitest'
import { CARD_LIMITS } from '../../../../libs/engine/src/index.ts'
import type { CardDesign } from '../api/card-design-client.ts'
import {
  chosenOf,
  draftOf,
  isMoved,
  MOST_BOXES,
  MOST_TABS,
  requestOf,
  shownCard,
  targetsOf,
  withHidden,
  withMoved,
  withNew,
  wrongIn,
  type CardDraft,
  type Naming,
} from './card-draft.ts'
import { box, DESIGN, nth, shape } from './test-card-design.ts'

const [PLACE, MAKING, DOORS] = [nth('box', 1), nth('box', 2), nth('box', 3)]
const CHECKS = nth('tab', 1)
const START = draftOf(DESIGN)
const inBox = (draft: CardDraft, key: string): readonly string[] | undefined =>
  draft.tabs.flatMap(({ boxes }) => boxes).find((one) => one.key === key)?.fields
const naming = (part: Partial<Naming>): Naming => ({
  ...{ tab: 'general', tabName: '', boxName: 'Ölçüler' },
  ...part,
})
const move = (names: readonly string[], key: string, draft = START): CardDraft =>
  withMoved(DESIGN, draft, names, key)
const make = (names: readonly string[], part: Partial<Naming> = {}, draft = START): CardDraft =>
  withNew(DESIGN, draft, names, naming(part))
const wrong = (part: Partial<Naming>, design: CardDesign = DESIGN): unknown =>
  wrongIn(design, draftOf(design), ['load'], naming(part))

describe('choosing', () => {
  it('takes no table, nothing twice, and nothing there is not; in the order of the card', () => {
    const names = ['old_no', 'speed', 'doors', 'checks', 'nothing', 'hall', 'speed']
    expect(chosenOf(DESIGN, START, names)).toEqual(['hall', 'speed', 'old_no'])
  })
})

describe('what is chosen', () => {
  it('goes to the end of a box, also from another one and from among what is hidden', () => {
    const next = move(['old_no', 'speed', 'hall'], MAKING)
    expect(inBox(next, MAKING)).toEqual(['built', 'maker', 'hall', 'speed', 'old_no'])
    expect([inBox(next, PLACE), next.hidden]).toEqual([['shaft', 'floor'], []])
  })

  it('goes to the end of the box it is in', () => {
    expect(inBox(move(['hall'], PLACE), PLACE)).toEqual(['shaft', 'floor', 'hall'])
  })

  it('goes back to its place where the order is that of the table', () => {
    const next = move(['load'], 'rest', move(['load', 'built'], PLACE))
    expect(inBox(next, 'rest')).toEqual(['load', 'speed', 'colour'])
    expect(inBox(move(['built'], 'rest', next), 'rest')).toEqual([
      'load',
      'speed',
      'colour',
      'built',
    ])
    expect(isMoved(DESIGN, move(['load'], 'rest'))).toBe(false)
  })

  it('goes into no table, and into nothing there is not', () => {
    expect(move(['load'], DOORS)).toBe(START)
    expect(move(['load'], 'box_that_is_gone')).toBe(START)
  })

  it('is hidden, and a table is not', () => {
    const next = withHidden(DESIGN, START, ['load', 'old_no', 'doors'])
    expect(next.hidden).toEqual(['old_no', 'load'])
    expect(inBox(next, DOORS)).toEqual(['doors'])
  })
})

describe('a new box', () => {
  it('stands above the other information in the first tab, one under the other', () => {
    const next = make(['speed'], { boxName: 'İkinci' }, make(['load']))
    expect(shape(next)).toEqual([
      [
        'general',
        ...[`${PLACE}: hall shaft floor`, `${MAKING}: built maker`, `${DOORS}: doors`],
        ...['Ölçüler: load', 'İkinci: speed', 'rest: colour', 'custom: paint'],
      ],
      [CHECKS, `${nth('box', 4)}: checks`],
      'hidden: old_no',
    ])
  })

  it('stands at the end of any other tab, and a new tab behind the others', () => {
    const inside = make(['load'], { tab: CHECKS })
    expect(shape(inside)).toContainEqual([CHECKS, `${nth('box', 4)}: checks`, 'Ölçüler: load'])
    const beside = make(['load'], { tab: null, tabName: ' Ölçü ' })
    expect(beside.tabs.map(({ name, key }) => name ?? key)).toEqual(['general', CHECKS, 'Ölçü'])
    expect(beside.tabs.at(-1)?.boxes.map(({ fields }) => fields)).toEqual([['load']])
  })

  it.each<[string, Partial<Naming>, unknown]>([
    ['no name', { boxName: '  ' }, { at: 'box', rule: 'empty' }],
    ['61 letters', { boxName: 'a'.repeat(61) }, { at: 'box', rule: 'long' }],
    ['60 letters', { boxName: 'a'.repeat(60) }, null],
    ['a letter nobody sees', { boxName: 'a\u200bb' }, { at: 'box', rule: 'unseen' }],
    ['the name of a box beside it', { boxName: ' YERİ ' }, { at: 'box', rule: 'same' }],
    ['that in the other language', { boxName: 'yeri  (EN)' }, { at: 'box', rule: 'same' }],
    ['the name of a table beside it', { boxName: 'Alan doors' }, { at: 'box', rule: 'same' }],
    ['the name of a box of another tab', { boxName: 'Yeri', tab: CHECKS }, null],
    ['a name of the card itself', { boxName: 'öteki bilgiler' }, { at: 'box', rule: 'fixed' }],
    ['the same in English', { boxName: 'History' }, { at: 'box', rule: 'fixed' }],
    ['a new tab without a name', { tab: null }, { at: 'tab', rule: 'empty' }],
    [
      'a new tab of a name there is',
      { tab: null, tabName: 'kontrol' },
      { at: 'tab', rule: 'same' },
    ],
    ['a new tab "Geçmiş"', { tab: null, tabName: 'Geçmiş' }, { at: 'tab', rule: 'fixed' }],
    [
      'a new tab whose box has none',
      { tab: null, tabName: 'Yeni', boxName: '' },
      { at: 'box', rule: 'empty' },
    ],
    ['a tab and a box of one name', { tab: null, tabName: 'Ölçüler' }, null],
  ])('with %s', (_, part, expected) => {
    expect(wrong(part)).toEqual(expected)
  })

  it('has another name than one that was made before it', () => {
    expect(wrongIn(DESIGN, make(['load']), ['speed'], naming({ boxName: 'ÖLÇÜLER' }))).toEqual({
      ...{ at: 'box', rule: 'same' },
    })
  })

  it('is refused where there are as many as the server takes; what is empty by then does not count', () => {
    expect([MOST_TABS, MOST_BOXES]).toEqual([CARD_LIMITS.tabs, CARD_LIMITS.boxes])
    const [general] = DESIGN.tabs
    if (general === undefined) throw new Error('no tab')
    const boxes = Array.from({ length: 95 }, (_, n) =>
      box(nth('box', n + 9), `K${String(n)}`, [`f${String(n)}`]),
    )
    const more = { ...DESIGN, tabs: [{ ...general, boxes: [...general.boxes, ...boxes] }] }
    expect(wrong({}, more)).toEqual({ at: 'box', rule: 'many' })
    expect(wrongIn(more, draftOf(more), ['f0'], naming({}))).toBeNull()
    const tabs = Array.from({ length: 29 }, (_, n) => ({
      ...{ id: nth('tab', n + 1), label: { tr: `S${String(n)}` } },
      boxes: [box(nth('box', n + 9), 'K', [`f${String(n)}`])],
    }))
    const many = { ...DESIGN, tabs: [general, ...tabs] }
    const asked = naming({ tab: null, tabName: 'Yeni' })
    expect(wrongIn(many, draftOf(many), ['load'], asked)).toEqual({ at: 'tab', rule: 'many' })
    expect(wrongIn(many, draftOf(many), ['f0'], asked)).toBeNull()
    expect(wrongIn(many, draftOf(many), ['load'], naming({}))).toBeNull()
  })
})

describe('what is drawn', () => {
  it('says what goes when it is saved: a box, and a tab, with nothing in it', () => {
    const made = make(['load'], { tab: null, tabName: 'Ölçü' })
    const { tabs } = shownCard(DESIGN, move(['load', 'built', 'maker'], 'rest', made))
    const empty = tabs.flatMap(({ key, isEmpty, boxes }) => [
      ...(isEmpty ? [key] : []),
      ...boxes.flatMap((one) => (one.isEmpty ? [one.label] : [])),
    ])
    expect(empty).toEqual([
      { tr: 'Yapım', en: 'Yapım (en)' },
      made.tabs[2]?.key,
      { name: 'Ölçüler' },
    ])
  })

  it('never says it of the two that are always there', () => {
    const { tabs } = shownCard(DESIGN, move(['load', 'speed', 'colour', 'paint'], PLACE))
    expect(tabs.flatMap(({ boxes }) => boxes).filter(({ isEmpty }) => isEmpty)).toEqual([])
  })

  it('leads to every box that takes a field, and says where they are now', () => {
    const [general, checks] = targetsOf(DESIGN, START, ['load', 'speed'])
    expect(general?.boxes.map(({ key, isHere, takes }) => [key, isHere, takes])).toEqual([
      ...[
        [PLACE, false, true],
        [MAKING, false, true],
      ],
      ...[
        ['rest', true, false],
        ['custom', false, true],
      ],
    ])
    expect(checks?.boxes).toEqual([])
    const here = targetsOf(DESIGN, START, ['hall'])[0]?.boxes[0]
    expect([here?.isHere, here?.takes]).toEqual([true, true])
  })
})

describe('what is asked for', () => {
  it('is the whole card, with the names alone that were given here', () => {
    const [general, checks] = DESIGN.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const closed = {
      ...DESIGN,
      tabs: [
        {
          ...general,
          boxes: [box(nth('box', 9), 'Kapalı', ['key'], { off: true }), ...general.boxes],
        },
        checks,
      ],
    }
    expect(
      requestOf(withNew(closed, draftOf(closed), ['load'], naming({ boxName: ' Ölçüler ' }))),
    ).toEqual({
      tabs: [
        {
          id: 'general',
          boxes: [
            { id: nth('box', 9), off: true, fields: ['key'] },
            { id: PLACE, fields: ['hall', 'shaft', 'floor'] },
            { id: MAKING, fields: ['built', 'maker'] },
            { id: DOORS, fields: ['doors'] },
            { id: null, label: 'Ölçüler', fields: ['load'] },
            { id: 'rest', fields: ['speed', 'colour'] },
            { id: 'custom', fields: ['paint'] },
          ],
        },
        { id: CHECKS, boxes: [{ id: nth('box', 4), fields: ['checks'] }] },
      ],
      hidden: ['old_no'],
    })
  })

  it('is nothing where everything stands as it did', () => {
    expect(isMoved(DESIGN, START)).toBe(false)
    expect(isMoved(DESIGN, move(['load'], 'rest', make(['load'])))).toBe(false)
    expect(isMoved(DESIGN, move(['floor'], PLACE))).toBe(false)
    expect(isMoved(DESIGN, move(['hall'], PLACE))).toBe(true)
    expect(isMoved(DESIGN, withHidden(DESIGN, START, ['hall']))).toBe(true)
  })
})
