import { describe, expect, it } from 'vitest'
import type { CellContext } from '../cell-value.ts'
import { linkEdit, ownLinkEdit, type CellSpot } from './cell-spot.ts'
import {
  changeNow,
  changeText,
  knownBy,
  linkedAt,
  NOTHING_SAID,
  partsAfter,
  textOfBoth,
  turned,
  wordsIn,
  wordsOfWrite,
  type LinkChange,
  type LinkedOne,
  type ListDraft,
} from './link-change.ts'
import { hintText } from './WriteStatus.tsx'

// What comes to a long list of links and what goes from it (decision 0032, "Parça T").

const SPOT: CellSpot = { field: 'doors', link: true, many: true }
const STANDS = [
  { id: 'a', name: 'K-1' },
  { id: 'b', name: 'K-2' },
  { id: 'c', name: null },
]
const change = (more: Partial<LinkChange>): LinkChange => ({
  ...{ added: [], removed: [], typed: '' },
  ...more,
})

describe('what is linked there', () => {
  it('has those without a name too: not to be told of is not to go', () => {
    const items = [
      { link: '1', id: 'a', key: 'K-1', label: 'K-1' },
      { link: '2', id: 'c', key: null, label: null },
    ]
    const stands = linkedAt({ doors: { items, hasHidden: true } }, SPOT)
    expect(stands).toEqual([
      { id: 'a', name: 'K-1' },
      { id: 'c', name: null },
    ])
    expect(partsAfter(change({ removed: [{ id: 'a', name: 'K-1' }] }), stands)).toEqual([
      { text: '', id: 'c' },
    ])
  })
})

const read = (text: string, stands: readonly LinkedOne[]): LinkChange =>
  changeNow(stands, wordsIn(text), NOTHING_SAID)

describe('the change', () => {
  it('that comes to nothing is none', () => {
    expect(partsAfter(change({}), STANDS)).toBeNull()
    expect(partsAfter(change({ typed: 'k-2' }), STANDS)).toBeNull()
    expect(partsAfter(change({ added: [{ id: 'a', name: 'K-1' }] }), STANDS)).toBeNull()
  })

  it('has what was typed and not chosen as a name to be looked up', () => {
    expect(partsAfter(change({ typed: 'K-9' }), STANDS)?.at(-1)).toEqual({ text: 'K-9' })
  })

  it('is read again from its text, but for one of two with the same name', () => {
    const made = change({
      added: [{ id: 'x', name: 'K-9' }],
      removed: [{ id: 'b', name: 'K-2' }],
      typed: 'K-8',
    })
    expect(changeText(made)).toBe('+ K-9; + K-8; − K-2')
    expect(read(changeText(made), STANDS)).toEqual(
      change({ added: [{ name: 'K-9' }, { name: 'K-8' }], removed: [{ id: 'b', name: 'K-2' }] }),
    )
    expect(read('− K-2', [...STANDS, { id: 'd', name: 'K-2' }])).toEqual(change({}))
  })

  it('is known by the ids of a write that was not saved, whatever stands there by now', () => {
    const before = ['a', 'b', 'c'].map((id) => ({ id, link: `l${id}` }))
    const parts = [
      { text: '', id: 'a' },
      { text: '', id: 'c' },
      { text: 'K-9', id: 'x' },
    ]
    const now = [...STANDS, { id: 'e', name: 'K-5' }]
    expect(changeNow(now, wordsOfWrite(parts, before), NOTHING_SAID)).toEqual(
      change({ added: [{ name: 'K-9', id: 'x' }], removed: [{ id: 'b', name: 'K-2' }] }),
    )
  })

  it('has what was not saved before, but for what is said the other way in the open list', () => {
    const before = wordsIn('+ K-8; + K-9; − K-1; − K-2')
    const changeOf = (draft: ListDraft): LinkChange => changeNow(STANDS, before, draft)
    const press = (said: ListDraft['said'], name: string, isThere: boolean): ListDraft['said'] =>
      turned(said, { name, isThere }, STANDS, changeOf)
    const back = press([], 'K-1', true)
    const both = press(back, 'K-9', false)
    expect(changeText(changeOf({ said: both, typed: '' }))).toBe('+ K-8; − K-2')
    // Pressed once more nothing is said of it.
    expect(press(press([], 'K-1', true), 'K-1', false)).toEqual([])
    // Typed in full it is wanted there, but for one that was taken out in this list.
    expect(changeText(changeOf({ said: [], typed: 'k-2' }))).toBe('+ K-8; + K-9; + k-2; − K-1')
    expect(partsAfter(changeOf({ said: [], typed: 'k-2' }), STANDS)?.map(({ id }) => id)).toEqual([
      ...['b', 'c', undefined, undefined],
    ])
    const out = [{ id: 'c', name: 'K-3', isThere: false }]
    expect(changeOf({ said: out, typed: '' }).removed).toHaveLength(3)
  })

  it('of a name that was found is of the record from then on, whatever that is called', () => {
    const said = [{ name: 'k 7', isThere: false }]
    expect(knownBy(said, STANDS)).toBe(said)
    const known = knownBy(said, [...STANDS, { id: 'z', name: 'K 7' }])
    expect(changeNow([{ id: 'z', name: 'K-7' }], [], { said: known, typed: '' }).removed).toEqual([
      { id: 'z', name: 'K-7' },
    ])
  })

  it('put over one that was not saved is told with that', () => {
    expect(textOfBoth('+ K-8; + K-9; − K-1', '+ K-1; − K-8; − K-2')).toBe(
      '+ K-1; + K-9; − K-8; − K-2',
    )
  })
})

describe('what is sent of a long list', () => {
  const links = (...ids: readonly string[]): readonly { link: string; id: string }[] =>
    ids.map((id) => ({ link: `l${id}`, id }))

  it('leaves what somebody else has added and taken out since', () => {
    // Somebody has added `e` and taken out `c`; this person has added `x` and taken out `b`.
    const sent = ownLinkEdit(['a', 'c', 'x'], links('a', 'b', 'c'), links('a', 'b', 'e'))
    expect(sent).toEqual({ add: ['x'], remove: ['lb'] })
    // Written as a whole, as a short cell is, it would undo both.
    expect(linkEdit(['a', 'c', 'x'], links('a', 'b', 'e'))).toEqual({
      ...{ add: ['c', 'x'], remove: ['lb', 'le'] },
    })
  })

  it('has nothing in it that both have done', () => {
    const sent = ownLinkEdit(['a', 'x'], links('a', 'b'), links('a', 'x'))
    expect(sent).toEqual({ add: [], remove: [] })
  })

  it('emptied, takes out those that stood there', () => {
    expect(ownLinkEdit(null, links('a', 'b'), links('a', 'b', 'e'))).toEqual({
      ...{ add: [], remove: ['la', 'lb'] },
    })
  })
})

it('a cell of the table with so many says that they are changed on the card', () => {
  const said = (['tr', 'en'] as const).map((locale) =>
    hintText('in_record', { locale } as CellContext),
  )
  expect(said).toEqual([
    'Bu hücre kaydın kartından değiştirilir.',
    'This cell is changed on the card of its record.',
  ])
})
