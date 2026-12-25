import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { cellUse, columnUse, type CellUse } from './cell-use.ts'
import { HEADING, letterOf } from './keys.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import {
  hasLetters,
  isFull,
  isTyped,
  NOTHING_TYPED,
  strokeOf,
  wayOf,
  withoutLast,
  withStroke,
  type EditWay,
  type Typing,
} from './typing.ts'
import type { ActiveCells } from './use-active-cell.ts'
import type { Way } from './write/steps.ts'
import {
  nextOpen,
  type Early,
  type EditMode,
  type EditStart,
  type GridWrites,
  type Lost,
  type Hint,
  typedInto,
  type TypedEarly,
} from './writing.ts'

export interface EditingOptions {
  /** Undefined: nothing is written here, or not yet. */
  readonly writes: GridWrites | undefined
  /** What it takes is on its way: what is typed is kept until it is there. */
  readonly isComing: boolean
  readonly cells: ActiveCells
  readonly columns: readonly GridColumn[]
  readonly layout: GridLayout
  readonly seen: RowsSeen
  readonly total: number
  /** Nothing happened, and this is why. */
  readonly onHint: ((hint: Hint, move: number) => void) | undefined
  /** Null: they have chosen another cell. */
  readonly onEarly: ((early: Early | null) => void) | undefined
}

export interface Editing {
  /** The cell somebody stands on is open. */
  readonly start: EditStart | null
  /** Its column; one of several where they are drawn as one. */
  readonly part: GridColumn | null
  /** Typed into it already, though it cannot be opened yet. */
  readonly waits: TypedEarly | null
  /** `typing`: what was typed after it, for the cell it leads to. */
  readonly end: (way: EditWay | null, typing?: Typing) => void
  /** `isSheet`: with a finger. */
  readonly open: (mode: EditMode, typed?: string | null, isSheet?: boolean) => void
  readonly hint: (hint: Hint) => void
  /** The person goes elsewhere: what waits to be opened is let go of, and that is said. */
  readonly abandon: () => void
  /** "Undo" and "Redo", by a key or a button (decision 0029). */
  readonly step: (way: Way) => void
  /** A key on a cell that is not open; true: it was one of these. */
  readonly onKey: (event: KeyboardEvent) => boolean
}

const LISTS: ReadonlySet<string> = new Set(['choice', 'boolean', 'link', 'party', 'user'])
const ONE_COLUMN = { left: -1, right: 1, before: -1, next: 1 } as const

/**
 * What opens a cell, what closes it, and where a person goes from there (decision 0024, section 1). An edit is
 * one object, held with the record and the column it is of (use-active-cell.ts); the text in its box is kept
 * under it by whoever writes. The elements on the page may come and go: only what is said here ends it.
 *
 * What is typed after a cell was chosen goes whole to the cells it is for. Where it is let go of, or an open cell
 * is closed and the person has not done it, they stand on no cell from then on: the rest goes nowhere either.
 */
export function useEditing(options: EditingOptions): Editing {
  const { writes, isComing, cells, columns, layout, seen, total, onHint, onEarly } = options
  const { active, edit, goTo, leave, setEdit } = cells
  const placed = active === null ? undefined : layout.columns[active.column]
  const record = active?.row === HEADING ? undefined : active?.record
  const move = active?.move ?? 0

  /** Of a row that is still on its way as far as its column can say. */
  const asWritten = (row: GridRow | undefined): GridRow | undefined =>
    row === undefined ? undefined : (writes?.over(row)?.row ?? row)
  const isGone = (row: GridRow | undefined): boolean =>
    row !== undefined && writes?.over(row)?.isGone === true
  const usedFor = (row: GridRow | undefined, column: PlacedColumn | undefined): CellUse =>
    column === undefined || isGone(row) ? 'locked' : cellUse(asWritten(row), column)

  const isReady = writes !== undefined && record !== undefined
  const part = placed?.parts.find(({ path }) => path === active?.path)
  const partUse =
    part === undefined || isGone(record) ? 'locked' : columnUse(asWritten(record), part)
  const start = isReady && partUse === 'open' ? edit : null
  const isWaiting = active !== null && !isReady && (writes !== undefined || isComing)
  const waiting = isWaiting ? edit : null

  const waits = waiting === null ? null : typedInto(columns, cells.path, waiting)
  const tellLost = (typing: Typing, path: string | null, why: Lost['why'] = 'early'): void => {
    if (!isTyped(typing)) return
    const typed = hasLetters(typing) ? typedInto(columns, path, typing) : null
    onEarly?.(typed === null ? 'not_ready' : { ...typed, why })
  }

  // The box may be drawn anew without an end of it: only here is it known that the edit is over. What was in it
  // is listed; the person who has not left it themselves is on no cell now.
  const opened = useRef<EditStart | null>(null)
  useLayoutEffect(() => {
    if (writes === undefined || start === null) return undefined
    opened.current = start
    return () => {
      writes.leave(start)
      leave(start)
    }
  }, [writes, start, leave])

  // One that waited, and will not be opened.
  const isLost = edit !== null && start === null && waiting === null
  useLayoutEffect(() => {
    if (!isLost) return
    if (opened.current !== edit) {
      tellLost(edit, cells.path, isReady ? 'closed' : (cells.why ?? 'early'))
      if (!isTyped(edit)) onEarly?.('not_ready')
    }
    leave(edit)
  })

  // A row under the list is saved once they are in it no more, wherever they have gone.
  const newRow = record?.isNew === undefined ? null : record
  const newRowNow = useRef(newRow)
  useLayoutEffect(() => {
    newRowNow.current = newRow
  })
  const standsIn = newRow?.id ?? null
  useLayoutEffect(() => {
    writes?.stand(newRowNow.current)
  }, [writes, standsIn])
  useLayoutEffect(
    () => () => {
      writes?.stand(null)
    },
    [writes],
  )

  const use = usedFor(record, placed)
  const open: Editing['open'] = (mode, typed = null, isSheet = false) => {
    // What was typed for it already is not to be typed again.
    if (active === null || active.row === HEADING || waits !== null) return
    const path = placed?.parts.at(-1)?.path
    if (use !== 'open' || path === undefined) {
      if (use !== 'open') onHint?.(use, move)
      return
    }
    const sheet = isSheet ? ({ isSheet } as const) : {}
    setEdit(() => ({ mode, typed, onward: null, run: path, ...sheet }))
  }

  const abandon = (): void => {
    if (waiting === null) return
    tellLost(waiting, cells.path)
    if (waits !== null) leave()
    else setEdit(() => null)
  }

  /** On to another cell, with what was typed for it already. */
  const goOn = (
    { row, record: isRecord }: { readonly row: number; readonly record?: GridRow },
    path: string,
    isOpen: boolean,
    run: string,
    typing: Typing,
  ): void => {
    const isTaken = isOpen && typing.isEnd !== true
    const sheet = edit?.isSheet === true ? ({ isSheet: true } as const) : {}
    const next = isTaken ? ({ ...typing, mode: 'type', run, ...sheet } as const) : null
    goTo(row, path, false, next, true, isRecord)
    if (!isTaken) letGo(typing, path, isOpen ? 'early' : 'closed')
  }
  /** There is no cell for what was typed after this one. */
  const letGo = (typing: Typing, path: string, why: Lost['why'] = 'early'): void => {
    if (!isTyped(typing) && typing.isEnd !== true) return
    tellLost(typing, path, why)
    leave()
  }
  const stay = (typing: Typing): void => {
    setEdit(() => null)
    letGo(typing, edit?.run ?? '')
  }

  /** The rows under the list go on for as long as the person does; not under one that is still as it came. */
  const addRow = (run: string | null, typing: Typing): boolean => {
    const added = writes?.addRow(seen.newRows, null) ?? null
    if (added === null) return false
    // Whoever began in a part of the number goes on with the number: the drawing and the spool have come along.
    const began = columns.find(({ path }) => path === run)
    const to = began === undefined || began.write?.key === true ? added.path : began.path
    goOn({ row: total, record: added.row }, to, isOpenIn(added.row, to), to, typing)
    return true
  }
  const isOpenIn = (row: GridRow | undefined, path: string): boolean => {
    const there = layout.columns.find(({ parts }) => parts.some((one) => one.path === path))
    return usedFor(row, there) === 'open'
  }
  const firstOpen = (row: GridRow | undefined): string | null => {
    const at = nextOpen(layout, (to) => usedFor(row, layout.columns[to]) === 'open', -1, 1)
    return at === null ? null : (layout.columns[at]?.parts[0]?.path ?? null)
  }

  const end: Editing['end'] = (way, typing = NOTHING_TYPED) => {
    if (active === null || edit === null) return
    const { row, column } = active
    if (way === null) {
      stay(typing)
      return
    }
    if (way === 'below' || way === 'above') {
      // One row up or down, in the column the person began in, and on with typing.
      const to = row + (way === 'below' ? 1 : -1)
      const { run } = edit
      if (to >= total && newRow !== null && addRow(run, typing)) return
      if (to < 0 || to >= total) {
        stay(typing)
        return
      }
      // One that is still on its way is opened when it is there.
      goOn({ row: to }, run, isOpenIn(seen.rowAt(to), run), run, typing)
      return
    }
    if (way === 'next' || way === 'before') {
      const isOpen = (at: number): boolean => usedFor(record, layout.columns[at]) === 'open'
      const at = nextOpen(layout, isOpen, column, ONE_COLUMN[way])
      const path = at === null ? undefined : layout.columns[at]?.parts[0]?.path
      if (path !== undefined) {
        goOn({ row }, path, true, edit.run, typing)
        return
      }
      // Behind the last cell of a new row comes the one under it.
      const isOnward = newRow !== null && way === 'next'
      const first = isOnward && row + 1 < total ? firstOpen(seen.rowAt(row + 1)) : null
      if (first !== null) goOn({ row: row + 1 }, first, true, first, typing)
      else if (!isOnward || row + 1 < total || !addRow(null, typing)) stay(typing)
      return
    }
    const isAside = way === 'left' || way === 'right'
    const at = isAside ? column + ONE_COLUMN[way] : column
    const path = (layout.columns[at] ?? placed)?.parts.at(-1)?.path
    const to = isAside ? row : row + (way === 'down' ? 1 : -1)
    if (path === undefined) return
    onEarly?.(null)
    goTo(Math.min(Math.max(to, 0), total - 1), path, false, null, true)
  }

  const letLastGo = (typing: EditStart): void => {
    const kept = withoutLast(typing)
    setEdit(() => (kept === null ? null : { ...typing, ...kept }))
  }
  const step: Editing['step'] = (way) => {
    // What waits for its cell is what was typed last: undone, it is as with Esc. It is not lost by a redo.
    if (waiting !== null && isTyped(waiting)) {
      if (way === 'undo') letLastGo(waiting)
      return
    }
    if (writes?.step(way) === 'box_open') onHint?.('box_open', move)
  }

  /** The cell is to be opened and cannot be yet: what is typed meanwhile is for it, and for those after it. */
  const onWaiting = (event: KeyboardEvent, typing: EditStart): boolean => {
    const stroke = strokeOf(event, event.getModifierState('AltGraph'))
    if (stroke === null) return false
    if (stroke === 'escape') {
      letLastGo(typing)
      return true
    }
    // Nothing was typed yet: the key does what it does on any cell.
    if (stroke === 'other' && !isTyped(typing)) return false
    const next = isFull(typing) ? typing : withStroke(typing, stroke, typing.mode === 'fix')
    if (next === null) {
      // It would lead elsewhere in the text, or to another cell: nobody can say what comes of it.
      tellLost(typing, cells.path)
      if (!isTyped(typing)) onEarly?.('not_ready')
      leave()
      return stroke === 'backspace'
    }
    if (isFull(next)) onEarly?.('full')
    setEdit(() => ({ ...typing, ...next }))
    return true
  }

  const onKey = (event: KeyboardEvent): boolean => {
    const column = placed?.parts[0]
    if (writes === undefined && !isComing) return false
    const undoes = wayOf(event)
    if (undoes !== null && start === null) {
      // Held down it would go on where nobody has looked yet.
      if (!event.repeat) step(undoes)
      return true
    }
    const letter = letterOf(event, event.getModifierState('AltGraph'))
    const isNowhere = active === null || active.row === HEADING
    if (letter !== null && isNowhere && (letter !== ' ' || cells.gone !== null)) {
      // They have lost their cell, or are in a heading: nothing takes it, and that is said.
      onEarly?.('no_cell')
      return true
    }
    if (active === null || active.row === HEADING || column === undefined) return false
    if (start !== null) return false
    if (waiting !== null) return onWaiting(event, waiting)
    const { key } = event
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
        if (use !== 'open') onHint?.(use, move)
        else if (!isReady) onEarly?.('not_ready')
        else if (writes.empty(record, column) === 'required') onHint?.('required', move)
        return true
      case 'Escape':
        return isReady && writes.forget(record, column)
      default:
        return false
    }
  }
  return {
    ...{ start, waits, end, open, abandon, onKey, step },
    part: start === null ? null : (part ?? null),
    hint: (hint) => {
      onHint?.(hint, move)
    },
  }
}
