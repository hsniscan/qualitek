import { describe, expect, it } from 'vitest'
import {
  hasLetters,
  isFull,
  isTyped,
  lastRecord,
  NOTHING_TYPED,
  strokeOf,
  typingText,
  withoutLast,
  withStroke,
  type Typing,
} from './typing.ts'

const HELD = { ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }
const after = (keys: readonly string[], isChange = false): Typing =>
  keys.reduce<Typing>((typing, key) => {
    const stroke = strokeOf({ ...HELD, key }, false)
    if (stroke === null) return typing
    if (stroke === 'escape') return withoutLast(typing) ?? NOTHING_TYPED
    const next = withStroke(typing, stroke, isChange)
    if (next === null) throw new Error(`${key} cannot be done over again`)
    return next
  }, NOTHING_TYPED)

describe('what is typed before a cell is open', () => {
  it.each([
    [['1', '2'], '12'],
    [['1', '3', 'Backspace', '2'], '12'],
    [['1', '2', 'Enter', '1', '4', 'Tab', 'x'], '12 ↵ 14 ⇥ x'],
    [['1', 'Shift', '2'], '12'],
    // One letter of two halves is one letter.
    [['a', '😀', 'Backspace'], 'a'],
    // The first half of a letter comes with the second.
    [['1', 'Enter', 'Dead', 'â', 'F2'], '1 ↵ â'],
    [['1', 'Enter', '2', 'Escape', '3'], '1 ↵ 3'],
    [['1', 'Escape'], ''],
  ])('%j is kept as %s', (keys, kept) => {
    expect(typingText(after(keys))).toBe(kept)
  })

  it('emptied it is a text all the same: the cell is to be empty', () => {
    expect(after(['1', 'Backspace'])).toEqual({ typed: '', onward: null })
    expect(after(['Backspace'])).toEqual({ typed: '', onward: null })
  })

  it('behind a text nobody has read yet nothing can be taken away from it', () => {
    expect(() => after(['Backspace', '2'], true)).toThrow('Backspace')
    expect(() => after(['1', 'Backspace', 'Backspace'], true)).toThrow('Backspace')
    expect(typingText(after(['1', '2', 'Backspace'], true))).toBe('1')
  })

  it('nor can a key that leads elsewhere be done over again, wherever it comes', () => {
    expect(() => after(['1', 'ArrowLeft'])).toThrow('ArrowLeft')
    expect(() => after(['1', 'Enter', '2', 'Delete'])).toThrow('Delete')
  })

  it('there is room for so many cells; the last is whole, and nothing is taken behind it', () => {
    const cells = Array.from({ length: 21 }, (_, n) => [String(n % 10), 'Enter']).flat()
    const full = after(cells)
    expect([isFull(full), isFull(after(cells.slice(0, -1)))]).toEqual([true, false])
    // Nor is there room again after Esc: they would be back in a cell they have left.
    expect(withoutLast(full)).toEqual(full)
  })

  it('every cell is for the row it was typed in; into one that is not read nothing leads', () => {
    const one = withStroke(NOTHING_TYPED, { letter: '1' }, false) ?? NOTHING_TYPED
    const two = withStroke(one, { way: 'below', record: 'oak' }, false) ?? NOTHING_TYPED
    const three = withStroke(two, { letter: '2' }, false) ?? NOTHING_TYPED
    expect([one, two, three].map(lastRecord)).toEqual([undefined, 'oak', 'oak'])
    expect(withoutLast(three)).toEqual(two)
    const end = withStroke(three, { way: 'below', record: null }, false) ?? NOTHING_TYPED
    expect([isFull(end), typingText(end)]).toEqual([true, '1 ↵ 2 ↵ '])
    expect(withoutLast(end)).toEqual(end)
  })

  it('a cell that is emptied or passed by has no letters', () => {
    const typed = [['1'], ['Enter', '1'], ['1', 'Backspace'], ['Enter'], []]
    expect(typed.map((keys) => hasLetters(after(keys)))).toEqual([true, true, false, false, false])
  })

  it('a key that is held with others is a command, not a letter', () => {
    expect(strokeOf({ ...HELD, key: 'v', ctrlKey: true }, false)).toBe('other')
    expect(strokeOf({ ...HELD, key: 'Tab', shiftKey: true }, false)).toEqual({ way: 'before' })
    expect(strokeOf({ ...HELD, key: 'Enter', shiftKey: true }, false)).toEqual({ way: 'above' })
    expect(strokeOf({ ...HELD, key: '@', ctrlKey: true, altKey: true }, true)).toEqual({
      letter: '@',
    })
  })

  it('only looked at, nothing was typed', () => {
    expect([isTyped(NOTHING_TYPED), isTyped(after(['1'])), isTyped(after(['Enter']))]).toEqual([
      ...[false, true, true],
    ])
  })
})
