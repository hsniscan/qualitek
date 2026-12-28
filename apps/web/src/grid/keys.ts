import type { GridLayout, Viewport } from './layout.ts'
import { HEAD_HEIGHT } from './layout.ts'

// Which cell a key leads to (decision 0021, section 5; the grid pattern of the ARIA practices).

/** Held with others, the first half of a letter, or no key of a text. */
export const ONLY_HELD = /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ScrollLock|Dead|F\d+)$/

/** The headings stand over the first row. */
export const HEADING = -1

export interface Cell {
  readonly row: number
  readonly column: number
}

export interface Pressed {
  readonly key: string
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly metaKey: boolean
}

export interface Extent {
  readonly rows: number
  readonly columns: number
  /** Rows in one screen, for Page Up and Page Down. */
  readonly page: number
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), Math.max(low, high))

/** One screen to the side: the first column that is not wholly in sight comes next to the frozen ones. */
export function columnAside(
  layout: GridLayout,
  view: Viewport,
  column: number,
  way: 1 | -1,
): number {
  const { columns, frozenCount, frozenWidth } = layout
  const room = Math.max(1, view.width - frozenWidth)
  const from = columns[Math.max(column, frozenCount)]
  if (from === undefined) return column
  const passes = columns.findIndex(
    ({ left, width }, at) => at >= frozenCount && left + width > from.left + way * room,
  )
  const found = passes === -1 ? columns.length - 1 : passes
  // At least one on, also where a column is wider than the screen.
  return clamp(
    way === 1 ? Math.max(found, column + 1) : Math.min(found, column - 1),
    0,
    columns.length - 1,
  )
}

/** Null: the key is not for moving. */
export function moveBy(
  pressed: Pressed,
  { row, column }: Cell,
  { rows, columns, page }: Extent,
  /** The column one screen to the side of what is in sight. */
  aside: (way: 1 | -1) => number,
): Cell | null {
  const { key, ctrlKey, altKey, shiftKey, metaKey } = pressed
  if (shiftKey || metaKey) return null
  const to = (nextRow: number, nextColumn: number): Cell => ({
    row: clamp(nextRow, HEADING, rows - 1),
    column: clamp(nextColumn, 0, columns - 1),
  })
  if (altKey) {
    if (key === 'PageDown') return to(row, aside(1))
    if (key === 'PageUp') return to(row, aside(-1))
    return null
  }
  switch (key) {
    case 'Home':
      return ctrlKey ? to(0, 0) : to(row, 0)
    case 'End':
      return ctrlKey ? to(rows - 1, columns - 1) : to(row, columns - 1)
    default:
      break
  }
  if (ctrlKey) return null
  switch (key) {
    case 'ArrowDown':
      return to(row + 1, column)
    case 'ArrowUp':
      return to(row - 1, column)
    case 'ArrowRight':
      return to(row, column + 1)
    case 'ArrowLeft':
      return to(row, column - 1)
    case 'PageDown':
      return to(Math.max(row, 0) + page, column)
    case 'PageUp':
      // Not into the headings: Page Up goes through the rows.
      return to(Math.max(row - page, 0), column)
    default:
      return null
  }
}

/**
 * The letter a key writes; null: it writes none. `isThird`: held with AltGr, which some systems tell as
 * Ctrl and Alt together, and which writes "@" and "#" on a Turkish keyboard.
 */
export function letterOf(
  { key, ctrlKey, altKey, metaKey }: Pick<Pressed, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>,
  isThird: boolean,
): string | null {
  if (metaKey || ((ctrlKey || altKey) && !isThird)) return null
  // Any other key is told by a word: "Enter", "Dead".
  return /^.$/su.test(key) ? key : null
}

/** Of the browser or the system, as F5, Ctrl+R and Alt+Left, or only held: the table does nothing with it. */
export function isOfBrowser(pressed: Pressed, isThird: boolean): boolean {
  const { key, ctrlKey, altKey, metaKey } = pressed
  if (letterOf(pressed, isThird) !== null || key === 'F2') return false
  if (ONLY_HELD.test(key)) return true
  if (altKey) return !/^Page(Up|Down)$/.test(key)
  return (ctrlKey || metaKey) && !/^([gyz]|Home|End|Arrow.+)$/i.test(key)
}

/** Opens the card of the row one stands in. */
export const isCardKey = ({ key, shiftKey, ctrlKey, altKey, metaKey }: Pressed): boolean =>
  key === 'Enter' && ctrlKey && !shiftKey && !altKey && !metaKey

/** Asks for the menu of what one stands on, as everywhere in the system. */
export const isMenuKey = ({ key, shiftKey, ctrlKey, altKey, metaKey }: Pressed): boolean =>
  !ctrlKey && !altKey && !metaKey && (key === 'ContextMenu' || (key === 'F10' && shiftKey))

export const rowsInPage = (height: number, rowHeight: number): number =>
  Math.max(1, Math.floor((height - HEAD_HEIGHT) / rowHeight) - 1)
