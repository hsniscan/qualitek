import { describe, expect, it } from 'vitest'
import {
  isTyped,
  NOTHING_TYPED,
  strokeOf,
  typingText,
  withoutLast,
  withStroke,
  type Typing,
} from './typing.ts'

const HELD = { ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }
const after = (keys: readonly string[], isChange = false): Typing =>
  keys.reduce((typing, key) => {
    const stroke = strokeOf({ ...HELD, key }, false)
    if (stroke === null) return typing
    if (stroke === 'escape') return withoutLast(typing) ?? NOTHING_TYPED
    return withStroke(typing, stroke, isChange)
  }, NOTHING_TYPED)

describe('what is typed before a cell is open', () => {
  it.each([
    [['1', '2'], '12'],
    [['1', '3', 'Backspace', '2'], '12'],
    [['1', '2', 'Enter', '1', '4', 'Tab', 'x'], '12 ↵ 14 ⇥ x'],
    [['1', 'Shift', '2'], '12'],
    // One letter of two halves is one letter.
    [['a', '😀', 'Backspace'], 'a'],
    // After a key that cannot be done over again nothing is taken.
    [['1', 'ArrowLeft', '2', 'Enter', '3'], '1 …'],
    [['1', 'Enter', '2', 'Dead', 'a'], '1 ↵ 2 …'],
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
    expect(after(['Backspace', '2'], true)).toEqual({
      ...{ typed: null, onward: { way: null, next: NOTHING_TYPED } },
    })
    expect(typingText(after(['1', '2', 'Backspace'], true))).toBe('1')
  })

  it('a key that is held with others is a command, not a letter', () => {
    expect(strokeOf({ ...HELD, key: 'v', ctrlKey: true }, false)).toBe('other')
    expect(strokeOf({ ...HELD, key: 'Tab', shiftKey: true }, false)).toEqual({ way: 'before' })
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
