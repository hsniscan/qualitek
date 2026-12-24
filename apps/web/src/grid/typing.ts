import { letterOf, type Pressed } from './keys.ts'

// What is typed before its cell can be opened: its row, or what writing takes, may still be on the way
// (decision 0024, section 1). Every key counts or none does. They are kept in their order, also those that
// lead on to the next cell, and done over again once the cell is there. Plain data and functions.

/** Where an open cell is left to. `next` and `before`: with Tab, to one that can be written. */
export type EditWay = 'below' | 'above' | 'next' | 'before' | 'up' | 'down' | 'left' | 'right'

export interface Typing {
  /** Null: nothing was; the cell begins with what stands there. */
  readonly typed: string | null
  /** What followed. `way` null: a key that cannot be done over again; none after it was kept. */
  readonly onward: { readonly way: EditWay | null; readonly next: Typing } | null
}
export const NOTHING_TYPED: Typing = { typed: null, onward: null }

/** Cells in a row; React does not follow more of them at once, and nobody types that far ahead. */
const MOST_CELLS = 20
/** Held with others, or no key of a text: nothing was typed yet. */
const HELD: ReadonlySet<string> = new Set([
  ...['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock'],
])

export type Stroke =
  { readonly letter: string } | { readonly way: EditWay } | 'backspace' | 'escape' | 'other'

/** Null: only held. */
export function strokeOf(pressed: Pressed, isThird: boolean): Stroke | null {
  const { key, shiftKey, ctrlKey, altKey, metaKey } = pressed
  if (HELD.has(key)) return null
  const letter = letterOf(pressed, isThird)
  if (letter !== null) return { letter }
  if (ctrlKey || altKey || metaKey) return 'other'
  if (key === 'Enter') return { way: shiftKey ? 'above' : 'below' }
  if (key === 'Tab') return { way: shiftKey ? 'before' : 'next' }
  if (key === 'Backspace') return 'backspace'
  return key === 'Escape' ? 'escape' : 'other'
}

const CUT: Typing['onward'] = { way: null, next: NOTHING_TYPED }

function shorter({ typed, onward }: Typing, isChange: boolean): Typing {
  // How long the text is that stands there nobody knows yet.
  if (isChange && (typed === null || typed === '')) return { typed, onward: CUT }
  return {
    typed: Array.from(typed ?? '')
      .slice(0, -1)
      .join(''),
    onward,
  }
}

/** `isChange`: what is typed comes after what stands in the cell, not over it. */
export function withStroke(
  typing: Typing,
  stroke: Exclude<Stroke, 'escape'>,
  isChange: boolean,
  cells = MOST_CELLS,
): Typing {
  const { typed, onward } = typing
  if (onward !== null) {
    if (onward.way === null) return typing
    const next = withStroke(onward.next, stroke, false, cells - 1)
    return { typed, onward: { way: onward.way, next } }
  }
  if (stroke === 'backspace') return shorter(typing, isChange)
  if (stroke === 'other') return { typed, onward: CUT }
  if ('letter' in stroke) return { typed: `${typed ?? ''}${stroke.letter}`, onward }
  return { typed, onward: cells === 0 ? CUT : { way: stroke.way, next: NOTHING_TYPED } }
}

/** Esc: what was typed into the last of the cells is not wanted. Null: that was the first. */
export function withoutLast({ typed, onward }: Typing): Typing | null {
  if (onward === null) return null
  const { way, next } = onward
  return { typed, onward: { way, next: withoutLast(next) ?? NOTHING_TYPED } }
}

export const isTyped = ({ typed, onward }: Typing): boolean => typed !== null || onward !== null

const SIGNS: Readonly<Partial<Record<EditWay, string>>> = {
  ...{ below: ' ↵ ', above: ' ↵ ', next: ' ⇥ ', before: ' ⇥ ' },
}
/** For the eye: that the keys were heard, and which. */
export const typingText = ({ typed, onward }: Typing): string =>
  `${typed ?? ''}${
    onward === null
      ? ''
      : onward.way === null
        ? ' …'
        : `${SIGNS[onward.way] ?? ' '}${typingText(onward.next)}`
  }`
