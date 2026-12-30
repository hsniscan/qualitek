import { describe, expect, it } from 'vitest'
import type { CardDesign, CardEffect } from '../api/card-design-client.ts'
import { named } from '../test/fixtures.ts'
import { withName, withoutBox } from './box-draft.ts'
import {
  draftOf,
  isMoved,
  MOST_BOXES,
  MOST_TABS,
  requestOf,
  shownCard,
  withHidden,
  withMoved,
  type CardDraft,
} from './card-draft.ts'
import { movedTabs, tabsDone, withTheirMoves } from './moved-boxes.ts'
import {
  besideTab,
  isBareTab,
  isNewTab,
  isTabChanged,
  metBoxes,
  newTabEditing,
  nextBeside,
  tabEditingOf,
  tabEditingWith,
  withoutTab,
  withTabEdited,
  withTabName,
  withTabPlaced,
  wrongTab,
  type TabEditing,
  type TabEditingPart,
} from './tab-draft.ts'
import { box, EFFECT, MOTOR, nth, PAPERS, shape, TABS } from './test-card-design.ts'

// What is done to a tab: D11, for the tabs.

const CHECKS = nth('tab', 1)
const START = draftOf(TABS)
const from = (draft: CardDraft, chosen: readonly string[] = []): TabEditing['from'] => ({
  ...{ draft, chosen },
})
const keys = ({ tabs }: CardDraft): readonly string[] => tabs.map(({ key }) => key)
const page = (
  key: string,
  called: string,
  part: TabEditingPart = {},
  draft = START,
): TabEditing => {
  const own = tabEditingOf(from(draft), key, { name: called, called })
  if (own === null) throw new Error(`no page of ${key}`)
  return tabEditingWith(own, part)
}
const fresh = (part: TabEditingPart, draft = START, chosen: readonly string[] = []): TabEditing =>
  tabEditingWith(newTabEditing(from(draft, chosen)), part)
const done = (editing: TabEditing, draft = START): CardDraft =>
  withTabEdited(TABS, draft, editing).draft
const wrong = (editing: TabEditing, draft = START, design: CardDesign = TABS): unknown =>
  wrongTab(design, draft, editing)

describe('where a tab stands', () => {
  it('is to the right of another one, and never before the first', () => {
    expect(keys(withTabPlaced(TABS, START, PAPERS, 'general'))).toEqual([
      ...['general', PAPERS, CHECKS, MOTOR],
    ])
    expect(keys(withTabPlaced(TABS, START, CHECKS, PAPERS))).toEqual([
      ...['general', MOTOR, PAPERS, CHECKS],
    ])
    for (const [key, after] of [
      ...[['general', MOTOR] as const, [MOTOR, 'gone'] as const, ['gone', MOTOR] as const],
      ...[[MOTOR, CHECKS] as const],
    ])
      expect(withTabPlaced(TABS, START, key, after)).toBe(START)
  })
  it('is what one of the others is, as the page lists them', () => {
    expect(besideTab(START, MOTOR).map(({ key }) => key)).toEqual(['general', CHECKS, PAPERS])
    expect(besideTab(START, null)).toHaveLength(4)
    expect(page(MOTOR, 'Motor').after).toBe(CHECKS)
    expect(fresh({}).after).toBe(PAPERS)
  })
  it('of two neighbours that changed places the one they took hold of has moved, until it is back', () => {
    const moved = (draft: CardDraft): unknown => movedTabs(TABS, draft).map(({ key }) => key)
    const left = withTabPlaced(TABS, START, MOTOR, 'general')
    const right = withTabPlaced(TABS, START, CHECKS, MOTOR)
    expect(keys(left)).toEqual(keys(right))
    expect([moved(left), moved(right)]).toEqual([[MOTOR], [CHECKS]])
    const back = withTabPlaced(TABS, left, MOTOR, CHECKS)
    expect([moved(back), isMoved(TABS, back)]).toEqual([[], false])
    expect(back.tabs.some(({ isTaken }) => isTaken === true)).toBe(false)
    // The other one is only given a name: nobody has moved it.
    expect(moved(done(page(CHECKS, 'Kontrol', { name: 'Test' }, left), left))).toEqual([MOTOR])
    expect(JSON.stringify(requestOf(left))).not.toContain('isTaken')
  })
})

describe('the summary', () => {
  const says = (tabs: Partial<CardEffect['tabs']>): CardEffect => ({
    ...EFFECT,
    tabs: { ...EFFECT.tabs, ...tabs },
  })
  const general = { id: 'general', label: null }
  /** As the server has it: the one on the left has gone to the right. */
  const told = says({
    moved: [{ id: 'tab_a', label: named('Kontrol'), after: { id: 'b', label: named('Motor') } }],
  })
  it('says the tab they moved, and what it stands beside, by the name it has by then', () => {
    const left = withTabPlaced(TABS, START, MOTOR, 'general')
    expect(withTheirMoves(TABS, left, told).tabs.moved).toEqual([
      { id: MOTOR, label: named('Motor'), after: general },
    ])
    const given = withTabName(withTabPlaced(TABS, START, CHECKS, MOTOR), MOTOR, 'Makine')
    expect(withTheirMoves(TABS, given, told).tabs.moved).toMatchObject([
      { label: named('Kontrol'), after: { label: { name: 'Makine' } } },
    ])
    // It is called after its box, which only the server knows.
    const renamed = [{ id: 'x', label: named('Muayene'), was: named('Kontrol') }]
    const both = withTheirMoves(TABS, given, { ...told, tabs: { ...told.tabs, renamed } })
    expect(both.tabs.moved).toMatchObject([{ label: named('Muayene') }])
  })
  it('tells a tab they removed from one that is empty, and says what a new one stands beside', () => {
    const nothing = tabsDone(TABS, START, EFFECT)
    expect([nothing.removed.size, nothing.beside]).toEqual([0, []])
    const empty = withMoved(TABS, withoutTab(START, MOTOR), ['report'], 'rest')
    const first = { name: 'Ölçüler', fields: ['load'] }
    const added = done(fresh({ name: 'Ölçü', first }, empty), empty)
    // The empty one is not there once it is saved: nothing stands beside it.
    expect(tabsDone(TABS, added, EFFECT)).toEqual({
      ...{ removed: new Set([MOTOR]), beside: [expect.objectContaining({ id: CHECKS })] },
    })
    const renamed = [{ id: 'x', label: named('Muayene'), was: named('Kontrol') }]
    const effect = { ...EFFECT, tabs: { ...EFFECT.tabs, renamed } }
    expect(tabsDone(TABS, added, effect).beside).toEqual([{ id: CHECKS, label: named('Muayene') }])
  })
  it('is left as the server has it where that counts otherwise', () => {
    expect(withTheirMoves(TABS, START, told)).toEqual(told)
    const left = withTabPlaced(TABS, START, MOTOR, 'general')
    expect(withTheirMoves(TABS, left, EFFECT)).toEqual(EFFECT)
  })
})

describe('the page of a tab', () => {
  it('is of every tab but the first one', () => {
    const by = { name: 'Genel', called: 'Genel' }
    expect(tabEditingOf(from(START), 'general', by)).toBeNull()
    expect(tabEditingOf(from(START), 'gone', by)).toBeNull()
    expect(page(MOTOR, 'Motor')).toMatchObject({ key: MOTOR, name: 'Motor', first: null })
  })
  it('gives it a name, and leaves those of its boxes; written again it keeps its own', () => {
    const next = done(page(CHECKS, 'Kontrol', { name: '  Test ' }))
    expect(requestOf(next).tabs[1]).toEqual({
      ...{ id: CHECKS, label: 'Test', boxes: [{ id: nth('box', 4), fields: ['checks'] }] },
    })
    const again = done(page(CHECKS, 'Kontrol', { name: 'Kontrol' }, next), next)
    expect(isMoved(TABS, again)).toBe(false)
  })
  it('makes a new one with its first box, in which is what they chose, where they say', () => {
    const editing = fresh({ first: { name: ' Ölçüler ' } }, START, ['load', 'old_no'])
    expect([editing.first, editing.isTouched]).toEqual([
      ...[{ name: ' Ölçüler ', fields: ['load', 'old_no'] }, true],
    ])
    const next = done(tabEditingWith(editing, { name: 'Yük', after: CHECKS }))
    expect(shape(next)).toMatchObject([{}, {}, ['Yük', 'Ölçüler: load old_no'], {}, {}, 'hidden: '])
    expect(next.tabs[2]).toMatchObject({ id: null, boxes: [{ id: null }] })
    expect(START.tabs).toHaveLength(4)
  })
  it('knows what going back would undo, and what is new here', () => {
    const own = tabEditingOf(from(START), MOTOR, { name: 'Motor', called: 'Motor' })
    if (own === null) throw new Error('no page')
    expect([isTabChanged(own, START), isNewTab(own)]).toEqual([false, false])
    expect(isTabChanged(own, withName(START, nth('box', 5), 'Elektrik'))).toBe(true)
    expect(isTabChanged(tabEditingWith(own, { after: 'general' }), START)).toBe(true)
    const editing = fresh({ name: 'Yük', first: { name: 'Ölçüler' } })
    const { key } = withTabEdited(TABS, START, editing)
    expect([isNewTab(editing), isNewTab({ ...editing, key })]).toEqual([true, true])
  })
  it('knows a tab that nothing is in', () => {
    const next = withMoved(TABS, START, ['report'], 'rest')
    expect([isBareTab(START, PAPERS), isBareTab(next, PAPERS)]).toEqual([false, true])
  })
})

describe('what a tab cannot be', () => {
  const first = { name: 'Ölçüler', fields: ['load'] }
  it.each([
    [' ', 'empty'],
    ['x'.repeat(61), 'long'],
    ['a\u200bb', 'unseen'],
    ['motor ', 'same'],
    ['geçmiş', 'fixed'],
    ['GENEL', 'fixed'],
  ])('called %j: %s', (name, rule) => {
    expect(wrong(page(CHECKS, 'Kontrol', { name }))).toEqual({ at: 'tab', rule })
    expect(wrong(fresh({ name, first }))).toEqual({ at: 'tab', rule })
  })
  it('new with a first box that has no name, or one of the card itself', () => {
    const called = (name: string): unknown =>
      wrong(fresh({ name: 'Yük', first: { ...first, name } }))
    expect([called(''), called('Öteki bilgiler'), called('Yük')]).toEqual([
      ...[{ at: 'box', rule: 'empty' }, { at: 'box', rule: 'fixed' }, null],
    ])
  })
  it('called as before, where another one was given that name here; but as one that is gone', () => {
    const taken = withTabName(withTabName(START, MOTOR, 'Makine'), CHECKS, 'Motor')
    expect(wrong(page(MOTOR, 'Motor', {}, taken), taken)).toEqual({ at: 'tab', rule: 'same' })
    const gone = withoutTab(START, MOTOR)
    expect(wrong(page(CHECKS, 'Kontrol', { name: 'Motor' }, gone), gone)).toBeNull()
  })
  it('one more than there can be; what is there already can be changed', () => {
    const tab = (n: number): CardDesign['tabs'][number] => ({
      ...{ id: `tab_${String(n)}`, label: named(`Sekme ${String(n)}`) },
      boxes: [box(`box_${String(n)}`, `Başlık ${String(n)}`, [`f${String(n)}`])],
    })
    const many = (n: number): CardDesign => ({
      ...TABS,
      tabs: [...TABS.tabs, ...Array.from({ length: n - TABS.tabs.length }, (_, i) => tab(i))],
    })
    const make = (n: number): unknown => {
      const draft = draftOf(many(n))
      return wrong(fresh({ name: 'Yük', first }, draft), draft, many(n))
    }
    expect([make(MOST_TABS - 1), make(MOST_TABS)]).toEqual([null, { at: 'tab', rule: 'many' }])
    const full = draftOf(many(MOST_TABS))
    expect(wrong(page(MOTOR, 'Motor', { name: 'Makine' }, full), full, many(MOST_TABS))).toBeNull()
    const [general, ...others] = TABS.tabs
    if (general === undefined) throw new Error('no tab')
    const boxes = Array.from({ length: MOST_BOXES - 9 }, (_, n) =>
      box(`more_${String(n)}`, `Başlık ${String(n)}`, [`f${String(n)}`]),
    )
    const wide = { ...TABS, tabs: [{ ...general, boxes: [...general.boxes, ...boxes] }, ...others] }
    expect(wrong(fresh({ name: 'Yük', first }, draftOf(wide)), draftOf(wide), wide)).toEqual({
      ...{ at: 'box', rule: 'many' },
    })
  })
})

describe('one up or one down', () => {
  it('is beside another one; the first tab stays, and nothing comes before it', () => {
    const next = (key: string): readonly unknown[] =>
      ([-1, 1] as const).map((way) => nextBeside(START.tabs, key, way))
    expect([CHECKS, MOTOR, PAPERS].map(next)).toEqual([
      [null, MOTOR],
      ['general', PAPERS],
      [CHECKS, null],
    ])
    expect([next('general'), next('tab_that_is_gone')]).toEqual([
      [null, null],
      [null, null],
    ])
  })
})

describe('a tab that is removed', () => {
  it('leaves its boxes at the end of the first one, as they are and in their order', () => {
    const next = withoutTab(withName(START, nth('box', 5), 'Elektrik'), MOTOR)
    expect(keys(next)).toEqual(['general', CHECKS, PAPERS])
    expect(next.tabs[0]?.boxes.slice(-3)).toMatchObject([
      { key: 'custom' },
      { key: nth('box', 5), name: 'Elektrik', isOff: false, fields: ['power', 'volts'] },
      { key: nth('box', 6), name: null, isOff: true, fields: ['heat'] },
    ])
    // A table that had given it its name keeps that itself.
    const shown = shownCard(TABS, withoutTab(START, CHECKS)).tabs[0]?.boxes.at(-1)
    expect(shown).toMatchObject({ label: named('Alan checks'), isTable: true })
    expect(withoutTab(START, 'general')).toBe(START)
  })
  it('takes a box with it that nothing is in', () => {
    const next = withoutTab(withHidden(TABS, START, ['heat']), MOTOR)
    expect(next.tabs[0]?.boxes.map(({ key }) => key)).not.toContain(nth('box', 6))
  })
  it('cannot be where a box of it is called what one of the first tab is; and says which', () => {
    const met = withName(withName(START, nth('box', 5), 'YERİ'), nth('box', 6), 'Isınma')
    expect(metBoxes(TABS, START, MOTOR)).toEqual([])
    expect(metBoxes(TABS, met, MOTOR)).toEqual([{ key: nth('box', 5), label: { name: 'YERİ' } }])
    // By now the other one is called otherwise, or gone.
    expect(metBoxes(TABS, withName(met, nth('box', 1), 'Konum'), MOTOR)).toEqual([])
    expect(metBoxes(TABS, withoutBox(TABS, met, nth('box', 1)), MOTOR)).toEqual([])
  })
})
