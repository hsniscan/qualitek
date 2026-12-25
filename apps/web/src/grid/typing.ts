import { letterOf, type Pressed } from './keys.ts'
import type { Way } from './write/steps.ts'

// What is typed before its cell can be opened: its row, or what writing takes, may still be on the way
// (decision 0024, section 1). They are kept in their order, also those that lead on to the next cell, and done
// over again once the cell is there: all of them or, after a key that cannot be, none. Plain data and functions.

/** Where an open cell is left to. `next` and `before`: with Tab, to one that can be written. */
export type EditWay = 'below' | 'above' | 'next' | 'before' | 'up' | 'down' | 'left' | 'right'

export interface Typing {
  /** Null: nothing was; the cell begins with what stands there. */
  readonly typed: string | null
  /** What followed. */
  readonly onward: { readonly way: EditWay; readonly next: Typing } | null
  /** Behind the last cell there is room for: nothing is kept for it, and nobody will stand in it. */
  readonly isEnd?: true
}
export const NOTHING_TYPED: Typing = { typed: null, onward: null }
const END: Typing = { ...NOTHING_TYPED, isEnd: true }

/** Cells after the first; React does not follow many more of them at once. */
const MOST_CELLS = 20
/** Held with others, the first half of a letter, or no key of a text: nothing was typed yet. */
const HELD = /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock|Dead|F\d+)$/

export type Stroke =
  { readonly letter: string } | { readonly way: EditWay } | 'backspace' | 'escape' | 'other'

/** Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z; on a Mac with the other key. Null: neither. */
export function wayOf({ key, shiftKey, ctrlKey, altKey, metaKey }: Pressed): Way | null {
  if (altKey || ctrlKey === metaKey) return null
  const letter = key.toLowerCase()
  if (letter === 'z') return shiftKey ? 'redo' : 'undo'
  return letter === 'y' && !shiftKey ? 'redo' : null
}

/** Null: only held. */
export function strokeOf(pressed: Pressed, isThird: boolean): Stroke | null {
  const { key, shiftKey, ctrlKey, altKey, metaKey } = pressed
  if (HELD.test(key)) return null
  const letter = letterOf(pressed, isThird)
  if (letter !== null) return { letter }
  // What is undone is what was typed last, and that waits here.
  if (wayOf(pressed) === 'undo') return 'escape'
  if (ctrlKey || altKey || metaKey) return 'other'
  if (key === 'Enter') return { way: shiftKey ? 'above' : 'below' }
  if (key === 'Tab') return { way: shiftKey ? 'before' : 'next' }
  if (key === 'Backspace') return 'backspace'
  return key === 'Escape' ? 'escape' : 'other'
}

const withoutLetter = (text: string): string => Array.from(text).slice(0, -1).join('')

/**
 * Null: it cannot be done over again, so nothing of it can. `isChange`: what is typed comes after what stands
 * in the cell, not over it.
 */
export function withStroke(
  typing: Typing,
  stroke: Exclude<Stroke, 'escape'>,
  isChange: boolean,
  cells = MOST_CELLS,
): Typing | null {
  const { typed, onward } = typing
  if (onward !== null) {
    const next = withStroke(onward.next, stroke, false, cells - 1)
    return next === null ? null : { typed, onward: { way: onward.way, next } }
  }
  if (stroke === 'other') return null
  if (stroke === 'backspace') {
    // How long the text is that stands there nobody knows yet.
    if (isChange && (typed === null || typed === '')) return null
    return { typed: withoutLetter(typed ?? ''), onward }
  }
  if ('letter' in stroke) return { typed: `${typed ?? ''}${stroke.letter}`, onward }
  return { typed, onward: { way: stroke.way, next: cells === 0 ? END : NOTHING_TYPED } }
}

/** There is room for nothing more. */
export const isFull = ({ onward, isEnd }: Typing): boolean =>
  onward === null ? isEnd === true : isFull(onward.next)

/** Esc: what was typed into the last of the cells is not wanted. Null: that was the first. */
export function withoutLast({ typed, onward }: Typing): Typing | null {
  if (onward === null) return null
  const { way, next } = onward
  return { typed, onward: { way, next: withoutLast(next) ?? NOTHING_TYPED } }
}

export const isTyped = ({ typed, onward }: Typing): boolean => typed !== null || onward !== null
/** Not only that a cell is to be emptied, or passed by. */
export const hasLetters = ({ typed, onward }: Typing): boolean =>
  (typed ?? '') !== '' || (onward !== null && hasLetters(onward.next))

const SIGNS: Readonly<Partial<Record<EditWay, string>>> = {
  ...{ below: ' ↵ ', above: ' ↵ ', next: ' ⇥ ', before: ' ⇥ ' },
}
/** For the eye: that the keys were heard, and which. */
export const typingText = ({ typed, onward }: Typing): string =>
  `${typed ?? ''}${onward === null ? '' : `${SIGNS[onward.way] ?? ' '}${typingText(onward.next)}`}`
