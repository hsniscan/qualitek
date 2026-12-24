import type { KeyboardEvent } from 'react'
import { cellUse, type CellUse } from './cell-use.ts'
import { HEADING, letterOf } from './keys.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridRow } from './types.ts'
import type { ActiveCells } from './use-active-cell.ts'
import {
  nextOpen,
  type EditMode,
  type EditStart,
  type EditWay,
  type GridWrites,
  type Hint,
} from './writing.ts'

export interface EditingOptions {
  /** Undefined: nothing is written here, or not yet. */
  readonly writes: GridWrites | undefined
  readonly cells: ActiveCells
  readonly layout: GridLayout
  readonly seen: RowsSeen
  readonly total: number
  /** Nothing happened, and this is why. */
  readonly onHint: ((hint: Hint, move: number) => void) | undefined
}

export interface Editing {
  /** The cell somebody stands on is open. */
  readonly start: EditStart | null
  readonly end: (way: EditWay | null) => void
  readonly open: (mode: EditMode, typed?: string | null) => void
  /** A key on a cell that is not open; true: it was one of these. */
  readonly onKey: (event: KeyboardEvent) => boolean
}

const LISTS: ReadonlySet<string> = new Set(['choice', 'boolean'])
const ONE_COLUMN = { left: -1, right: 1, before: -1, next: 1 } as const

/** What opens a cell, what closes it, and where a person goes from there (decision 0024, section 1). */
export function useEditing(options: EditingOptions): Editing {
  const { writes, cells, layout, seen, total, onHint } = options
  const { active, goTo, setEdit } = cells
  const placed = active === null ? undefined : layout.columns[active.column]
  const record = active?.row === HEADING ? undefined : active?.record

  const usedFor = (row: GridRow | undefined, column: PlacedColumn | undefined): CellUse => {
    if (writes === undefined || row === undefined || column === undefined) return 'locked'
    const over = writes.over(row)
    return over?.isGone === true ? 'locked' : cellUse(over?.row ?? row, column)
  }
  const use = usedFor(record, placed)
  const start = use === 'open' ? (active?.edit ?? null) : null

  const open = (mode: EditMode, typed: string | null = null): void => {
    if (writes === undefined || active === null || record === undefined) return
    const path = placed?.parts.at(-1)?.path
    if (use !== 'open' || path === undefined) {
      if (use !== 'open') onHint?.(use, active.move)
      return
    }
    setEdit({ mode, typed, run: path })
  }

  /** One row up or down, in the column the person began in, and on with typing. */
  const toRow = (row: number, run: string): void => {
    if (row < 0 || row >= total) {
      setEdit(null)
      return
    }
    const next = seen.rowAt(row)
    const column = layout.columns.find(({ parts }) => parts.some(({ path }) => path === run))
    // One that is still on its way is opened when it is there.
    const isOpen = next === undefined || usedFor(next, column) === 'open'
    goTo(row, run, false, isOpen ? { mode: 'type', typed: null, run } : null)
  }

  const end = (way: EditWay | null): void => {
    if (active === null || active.edit === null) return
    const { row, column, edit } = active
    if (way === null) {
      setEdit(null)
      return
    }
    if (way === 'below' || way === 'above') {
      toRow(row + (way === 'below' ? 1 : -1), edit.run)
      return
    }
    if (way === 'next' || way === 'before') {
      const isOpen = (at: number): boolean => usedFor(record, layout.columns[at]) === 'open'
      const at = nextOpen(layout, isOpen, column, ONE_COLUMN[way])
      const path = at === null ? undefined : layout.columns[at]?.parts[0]?.path
      if (path === undefined) setEdit(null)
      else goTo(row, path, false, { mode: 'type', typed: null, run: edit.run })
      return
    }
    const isAside = way === 'left' || way === 'right'
    const at = isAside ? column + ONE_COLUMN[way] : column
    const path = (layout.columns[at] ?? placed)?.parts.at(-1)?.path
    const to = isAside ? row : row + (way === 'down' ? 1 : -1)
    if (path !== undefined) goTo(Math.min(Math.max(to, 0), total - 1), path, false)
  }

  const onKey = (event: KeyboardEvent): boolean => {
    const column = placed?.parts[0]
    if (writes === undefined || active === null) return false
    if (record === undefined || column === undefined || start !== null) return false
    const { key } = event
    const letter = letterOf(event, event.getModifierState('AltGraph'))
    if (letter !== null && letter !== ' ') {
      open('type', letter)
      return true
    }
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false
    switch (key) {
      case 'F2':
        open('fix')
        return true
      case 'Enter':
        if (!event.repeat) open('fix')
        return true
      case ' ':
        // Not a text that nobody sees, which would empty the cell; a list opens as lists do.
        if (use === 'open' && LISTS.has(column.type)) open('fix')
        return true
      case 'Delete':
      case 'Backspace':
        if (use !== 'open') onHint?.(use, active.move)
        else if (writes.empty(record, column) === 'required') onHint?.('required', active.move)
        return true
      case 'Escape':
        return writes.forget(record, column)
      default:
        return false
    }
  }
  return { start, end, open, onKey }
}
