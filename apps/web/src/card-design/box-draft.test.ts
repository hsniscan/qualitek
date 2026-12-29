import { describe, expect, it } from 'vitest'
import { named } from '../test/fixtures.ts'
import {
  canRemove,
  editingOf,
  editingWith,
  groupsFor,
  lastPlace,
  newEditing,
  nextPlace,
  withEdited,
  withOff,
  withoutBox,
  withPlaced,
  withPut,
  wrongEditing,
  wrongPut,
  type Editing,
  type EditingPart,
} from './box-draft.ts'
import {
  draftOf,
  isMoved,
  requestOf,
  shownCard,
  withHidden,
  withMoved,
  withNew,
  type CardDraft,
} from './card-draft.ts'
import { box, DESIGN, MOTOR, nth, PAPERS, shape, TABS, withShifted } from './test-card-design.ts'

// What is done to a box as a whole: D11, for the boxes.

const [PLACE, MAKING, DOORS] = [nth('box', 1), nth('box', 2), nth('box', 3)]
const [CHECKS, CHECK_BOX] = [nth('tab', 1), nth('box', 4)]
const START = draftOf(DESIGN)
const keysIn = (draft: CardDraft, tab = 'general'): readonly string[] =>
  draft.tabs.find(({ key }) => key === tab)?.boxes.map(({ key }) => key) ?? []
const fieldsOf = (draft: CardDraft, key: string): readonly string[] | undefined =>
  draft.tabs.flatMap(({ boxes }) => boxes).find((one) => one.key === key)?.fields
/** The page of a box, with this done on it. */
const page = (
  key: string,
  called: string,
  part: EditingPart | null = null,
  draft = START,
  name = called,
): Editing => {
  const own = editingOf(DESIGN, draft, key, { name, called })
  if (own === null) throw new Error(`no page of ${key}`)
  return part === null ? own : editingWith(draft, own, part)
}
const done = (editing: Editing, draft = START): CardDraft =>
  withEdited(DESIGN, draft, editing).draft
const fresh = (part: EditingPart, tab = 'general', names: readonly string[] = []): Editing => {
  const own = newEditing(START, tab, names)
  if (own === null) throw new Error('no page')
  return editingWith(START, own, part)
}

describe('closing a box', () => {
  it('leaves it where it is with what is in it, and asks for it closed', () => {
    const next = withOff(START, DOORS, true)
    expect(shape(next)).toEqual(shape(START))
    expect(isMoved(DESIGN, next)).toBe(true)
    expect(requestOf(next).tabs[0]?.boxes[2]).toEqual({ id: DOORS, off: true, fields: ['doors'] })
    expect(isMoved(DESIGN, withOff(next, DOORS, false))).toBe(false)
  })
  it('can be done to "Öteki bilgiler", and never to "Ek alanlar"', () => {
    expect(isMoved(DESIGN, withOff(START, 'rest', true))).toBe(true)
    expect(withOff(START, 'custom', true)).toBe(START)
  })
})

describe('putting it elsewhere', () => {
  it('goes one up and one down in its tab, and stops at both ends', () => {
    const up = withShifted(DESIGN, START, 'rest', -1)
    expect(keysIn(up)).toEqual([PLACE, MAKING, 'rest', DOORS, 'custom'])
    expect([isMoved(DESIGN, up), isMoved(DESIGN, withShifted(DESIGN, up, 'rest', 1))]).toEqual([
      true,
      false,
    ])
    expect(keysIn(withShifted(DESIGN, START, 'rest', 1)).slice(-2)).toEqual(['custom', 'rest'])
    expect(withShifted(DESIGN, START, 'custom', 1)).toBe(START)
    const top = withPlaced(DESIGN, START, 'rest', 'general', null)
    expect(keysIn(top)[0]).toBe('rest')
    expect(withShifted(DESIGN, top, 'rest', -1)).toBe(top)
    expect(keysIn(withShifted(DESIGN, top, PLACE, -1))[0]).toBe(PLACE)
  })
  it('goes past the end of its tab into the one beside it, and all the way back', () => {
    let draft = draftOf(TABS)
    const at: string[] = []
    const go = (way: -1 | 1): void => {
      for (;;) {
        const place = nextPlace(draft.tabs, MAKING, way)
        if (place === null) return
        draft = withPut(TABS, draft, MAKING, place)
        at.push(`${place.tab === 'general' ? 'g' : place.tab.slice(-1)}${String(place.at)}`)
      }
    }
    go(1)
    // Under each of its own tab, and over and under each of the others.
    expect(at).toEqual([...['g2', 'g3', 'g4', '10', '11', '20', '21', '22', '30', '31']])
    expect(keysIn(draft, PAPERS)).toEqual([nth('box', 7), MAKING])
    at.length = 0
    go(-1)
    expect(at).toEqual([...['30', '22', '21', '20', '11', '10', 'g4', 'g3', 'g2', 'g1', 'g0']])
    expect(isMoved(TABS, withPut(TABS, draft, MAKING, { tab: 'general', at: 1 }))).toBe(false)
  })
  it('keeps the two that are always there in the first tab', () => {
    const start = draftOf(TABS)
    expect(nextPlace(start.tabs, 'custom', 1)).toBeNull()
    expect(nextPlace(start.tabs, 'rest', 1)).toEqual({ tab: 'general', at: 4 })
    expect(nextPlace(start.tabs, 'no_box', 1)).toBeNull()
    for (const key of ['rest', 'custom'])
      expect(withPut(TABS, start, key, { tab: MOTOR, at: 0 })).toBe(start)
    expect(keysIn(withPut(TABS, start, 'custom', { tab: 'general', at: 0 }))[0]).toBe('custom')
  })
  it('is refused beside one of its name, as from its own page, and never in its own tab', () => {
    const [there, here] = [
      { tab: CHECKS, at: 0 },
      { tab: 'general', at: 0 },
    ]
    const same = withEdited(DESIGN, START, page(CHECK_BOX, 'Alan checks', { name: 'Yapım' })).draft
    expect(wrongPut(DESIGN, START, MAKING, there)).toBeNull()
    expect(wrongPut(DESIGN, same, MAKING, there)).toEqual({ at: 'box', rule: 'same' })
    expect(wrongPut(DESIGN, same, CHECK_BOX, here)).toEqual({ at: 'box', rule: 'same' })
    // With the name it was given here, which the other one has not.
    const named = withEdited(DESIGN, same, page(MAKING, 'Yapım', { name: 'Üretim' }, same)).draft
    expect(wrongPut(DESIGN, named, MAKING, there)).toBeNull()
    expect(wrongPut(DESIGN, same, MAKING, here)).toBeNull()
  })
  it('takes another tab: there it is the last one until they say; back in its own it is where it was', () => {
    const own = page(MAKING, 'Yapım')
    expect([own.tab, own.after]).toEqual(['general', PLACE])
    const there = editingWith(START, own, { tab: CHECKS })
    expect(there.after).toBe(CHECK_BOX)
    expect(editingWith(START, there, { tab: 'general' }).after).toBe(PLACE)
    const next = done(editingWith(START, there, { after: null }))
    expect([keysIn(next), keysIn(next, CHECKS)]).toEqual([
      [PLACE, DOORS, 'rest', 'custom'],
      [MAKING, CHECK_BOX],
    ])
    expect(isMoved(DESIGN, next)).toBe(true)
  })
  it('is above "Öteki bilgiler" when it is new in the first tab', () => {
    expect(lastPlace(START, 'general', null)).toBe(DOORS)
    expect(
      lastPlace(withPlaced(DESIGN, START, 'rest', 'general', null), 'general', null),
    ).toBeNull()
  })
  it('takes a table with its box', () => {
    const next = done(page(DOORS, 'Alan doors', { tab: CHECKS }))
    expect(shape(next)).toContainEqual([CHECKS, `${CHECK_BOX}: checks`, `${DOORS}: doors`])
  })
})

describe('what is in it', () => {
  it('takes what is ticked, and lets go of the others: to the rest, and an added column to its own', () => {
    const paint = done(page(MAKING, 'Yapım', { fields: ['built', 'maker', 'paint', 'old_no'] }))
    expect([fieldsOf(paint, MAKING), paint.hidden]).toEqual([
      ['built', 'maker', 'paint', 'old_no'],
      [],
    ])
    const next = done(page(MAKING, 'Yapım', { fields: ['maker'] }, paint), paint)
    expect(['rest', 'custom', MAKING].map((key) => fieldsOf(next, key))).toEqual([
      ['load', 'speed', 'colour', 'built', 'old_no'],
      ['paint'],
      ['maker'],
    ])
  })
  it('is as it was when what was unticked is ticked again', () => {
    const own = page(MAKING, 'Yapım', { fields: ['maker'] })
    expect(isMoved(DESIGN, done(editingWith(START, own, { fields: ['maker', 'built'] })))).toBe(
      false,
    )
  })
  it('is listed by the box it is in: its own first, then the rest, then the others, and what is hidden', () => {
    const groups = groupsFor(DESIGN, START, MAKING)
    expect(groups.map(({ box: one, fields }) => [one?.key, fields.length])).toEqual([
      ...[
        [MAKING, 2],
        ['rest', 3],
      ],
      ...[
        [PLACE, 3],
        ['custom', 1],
        [undefined, 1],
      ],
    ])
    expect(groupsFor(DESIGN, START, null)[0]?.box?.key).toBe('rest')
  })
})

describe('its name', () => {
  it('is asked for when it is another one, and not when it is written as it was', () => {
    const next = done(page(PLACE, 'Yeri', { name: ' Konumu ' }))
    expect(requestOf(next).tabs[0]?.boxes[0]).toMatchObject({ id: PLACE, label: 'Konumu' })
    expect(isMoved(DESIGN, next)).toBe(true)
    const again = done(page(PLACE, 'Yeri', { name: 'Yeri ' }, next, 'Konumu'), next)
    expect(requestOf(again).tabs[0]?.boxes[0]).not.toHaveProperty('label')
    expect(isMoved(DESIGN, again)).toBe(false)
  })
  it('may stay away where the box never had one', () => {
    const boxes = [box('box_x', null, ['a']), ...(DESIGN.tabs[0]?.boxes ?? [])]
    const design = { ...DESIGN, tabs: [{ id: 'general', label: null, boxes }] }
    const draft = draftOf(design)
    const own = editingOf(design, draft, 'box_x', { name: '', called: '' })
    if (own === null) throw new Error('no page')
    expect(wrongEditing(design, draft, editingWith(draft, own, { isOff: true }))).toBeNull()
  })
  it.each<[string, EditingPart, string | null]>([
    ['none', { name: ' ' }, 'empty'],
    ['one that is too long', { name: 'a'.repeat(61) }, 'long'],
    ['that of a box beside it', { name: 'YAPIM' }, 'same'],
    ['its own in other letters', { name: 'YERİ' }, null],
    ['one of the card itself', { name: 'Geçmiş' }, 'fixed'],
    ['that of a table of another tab', { name: 'Alan checks' }, null],
    ['the same there', { name: 'Alan checks', tab: CHECKS }, 'same'],
  ])('is refused where it cannot be: %s', (_, part, rule) => {
    expect(wrongEditing(DESIGN, START, page(PLACE, 'Yeri', part))).toEqual(
      rule === null ? null : { at: 'box', rule },
    )
  })
  it('is refused too where it comes beside one that was given it here', () => {
    const naming = { tab: CHECKS, tabName: '', boxName: 'Yeri' }
    const draft = withNew(DESIGN, START, ['load'], naming)
    const own = page(PLACE, 'Yeri', { tab: CHECKS }, draft)
    expect(wrongEditing(DESIGN, draft, own)).toEqual({ at: 'box', rule: 'same' })
  })
  it('is refused where it comes beside one that is called so by everybody, and not where it stays', () => {
    const tabs = DESIGN.tabs.map((tab) => ({
      ...tab,
      boxes: tab.boxes.map((one) =>
        one.id === CHECK_BOX ? { ...one, label: named('Yeri') } : one,
      ),
    }))
    const design = { ...DESIGN, tabs }
    const wrong = (part: EditingPart): unknown =>
      wrongEditing(design, START, page(PLACE, 'Yeri', part))
    expect(wrong({ tab: CHECKS })).toEqual({ at: 'box', rule: 'same' })
    expect(wrong({ tab: CHECKS, name: 'Konum' })).toBeNull()
    expect(wrong({ isOff: true })).toBeNull()
  })
})

describe('a new one', () => {
  it('has what is ticked, stands where they say, and may be closed', () => {
    const editing = fresh({ name: 'Ölçüler', after: PLACE, isOff: true }, 'general', ['load'])
    const { draft, key } = withEdited(DESIGN, START, editing)
    expect(keysIn(draft)).toEqual([PLACE, key, MAKING, DOORS, 'rest', 'custom'])
    expect(requestOf(draft).tabs[0]?.boxes[1]).toEqual({
      ...{ id: null, label: 'Ölçüler', off: true, fields: ['load'] },
    })
    expect(newEditing(START, 'no_tab', [])).toBeNull()
  })
  it('is never what a box that is gone by now becomes', () => {
    const later = withoutBox(DESIGN, START, MAKING)
    expect(done(page(MAKING, 'Yapım', { name: 'İmalat', fields: ['load'] }), later)).toBe(later)
  })
  it('may be made before anything is in it: that is no change yet, and it says that it goes', () => {
    const { draft, key } = withEdited(DESIGN, START, fresh({ name: 'Ölçüler' }))
    expect(isMoved(DESIGN, draft)).toBe(false)
    expect(shownCard(DESIGN, draft).tabs[0]?.boxes.find((one) => one.key === key)?.isEmpty).toBe(
      true,
    )
  })
  it('is refused without a name, and where there are as many as the server takes', () => {
    expect(wrongEditing(DESIGN, START, fresh({ isOff: false }))).toEqual({
      ...{ at: 'box', rule: 'empty' },
    })
    const more = Array.from({ length: 95 }, (_, n) => box(`b${String(n)}`, `K${String(n)}`, ['f']))
    const [general] = DESIGN.tabs
    if (general === undefined) throw new Error('no tab')
    const design = {
      ...DESIGN,
      tabs: [
        {
          ...general,
          boxes: [
            ...general.boxes,
            ...more.map((one, n) => ({
              ...one,
              fields: [{ name: `f${String(n)}`, label: named('F') }],
            })),
          ],
        },
      ],
    }
    const draft = draftOf(design)
    const own = newEditing(draft, 'general', ['load'])
    if (own === null) throw new Error('no page')
    const editing = editingWith(draft, own, { name: 'Yeni' })
    expect(wrongEditing(design, draft, editing)).toEqual({ at: 'box', rule: 'many' })
    expect(wrongEditing(design, draft, { ...editing, fields: ['f0'] })).toBeNull()
  })
})

describe('removing it', () => {
  it('keeps what was in it on the card', () => {
    const draft = withMoved(DESIGN, START, ['paint'], MAKING)
    const next = withoutBox(DESIGN, draft, MAKING)
    expect(keysIn(next)).toEqual([PLACE, DOORS, 'rest', 'custom'])
    expect([fieldsOf(next, 'rest'), fieldsOf(next, 'custom')]).toEqual([
      ['load', 'speed', 'colour', 'built', 'maker'],
      ['paint'],
    ])
    expect(isMoved(DESIGN, next)).toBe(true)
  })
  it('is not for a table, nor for the two that are always there', () => {
    const all = [PLACE, DOORS, 'rest', 'custom', 'no_box']
    expect(all.filter((key) => canRemove(DESIGN, START, key))).toEqual([PLACE])
    expect(withoutBox(DESIGN, START, DOORS)).toBe(START)
    expect(editingOf(DESIGN, START, 'rest', { name: '', called: '' })).toBeNull()
  })
  it('is no change where the box was made here and nothing had been in it', () => {
    const { draft, key } = withEdited(DESIGN, START, fresh({ name: 'Ölçüler' }))
    expect(withoutBox(DESIGN, draft, key)).toEqual(START)
  })
  it('leaves what is hidden hidden', () => {
    const draft = withHidden(DESIGN, START, ['built'])
    expect(withoutBox(DESIGN, draft, MAKING).hidden).toEqual(['old_no', 'built'])
  })
})
