import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { cellUse, columnUse, type CellUse } from './cell-use.ts'
import { HEADING, letterOf } from './keys.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import { rowName } from './row-name.ts'
import type { RowsSeen } from './row-store.ts'
import type { GridColumn, GridRow } from './types.ts'
import {
  hasLetters,
  isFull,
  isTyped,
  lastRecord,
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
  /** As in GridProps. */
  readonly isPaged: boolean
  readonly onRowPage: ((record: string) => void) | undefined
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
  /** The number of a row that is no record yet, where it is a single cell: true, the page of that row is opened. */
  readonly page: (row: number) => boolean
  /** The person goes elsewhere: what waits to be opened is let go of, and that is said. */
  readonly abandon: () => void
  /**
   * Before anything else hears of a key: true, it is one of a text, and there is no row yet to take it; or it comes
   * after such a one.
   */
  readonly refuse: (event: KeyboardEvent) => boolean
  /** They have gone elsewhere with the mouse: a key means again what it does for whoever stands on no cell. */
  readonly endRefusal: () => void
  /** "Undo" and "Redo", by a key or a button (decision 0029). */
  readonly step: (way: Way) => void
  /** A key on a cell that is not open; true: it was one of these. */
  readonly onKey: (event: KeyboardEvent) => boolean
}

const LISTS: ReadonlySet<string> = new Set(['choice', 'boolean', 'link', 'party', 'user'])
const ONE_COLUMN = { left: -1, right: 1, before: -1, next: 1 } as const
/** The name of none. */
const NO_ROW = ''
/** Of a text, beside its letters. */
const TEXT_KEYS: ReadonlySet<string> = new Set(['Enter', 'Backspace', 'Delete', 'F2'])
/** By the clock of the events, whichever that is. */
const now = (): number => new Event('now').timeStamp

/**
 * What opens a cell, what closes it, and where a person goes from there (decision 0024, section 1). An edit is
 * one object, held with the record and the column it is of (use-active-cell.ts); the text in its box is kept
 * under it by whoever writes. The elements on the page may come and go: only what is said here ends it.
 *
 * A letter goes to the record that stands in its cell on screen when the key is pressed. In a row that is still on
 * its way there is none: it takes nothing, that is said, and no key does anything from then on, until Esc brings
 * them back there or they press something. Whoever types without looking goes on with the value of the next row: it
 * may not come into the one before, and Tab and Enter may not lead them to a button and press it.
 *
 * What is typed after a cell was chosen goes whole to the cells it is for. Where it is let go of, or an open cell
 * is closed and the person has not done it, they stand on no cell from then on: the rest goes nowhere either.
 */
export function useEditing(options: EditingOptions): Editing {
  const { writes, isComing, cells, columns, layout, seen, total, onHint, onEarly } = options
  const { isPaged, onRowPage } = options
  const { active, edit, goTo, leave, refuse: stopKeys, setEdit } = cells
  const placed = active === null ? undefined : layout.columns[active.column]
  const record = active?.row === HEADING ? undefined : active?.record
  const move = active?.move ?? 0
  const isUnread = active !== null && active.row !== HEADING && record === undefined

  /** Of a row that is not read as far as its column can say. */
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
  const waiting = record !== undefined && writes === undefined && isComing ? edit : null

  const waits = waiting === null ? null : typedInto(columns, cells.path, waiting)
  const tellLost = (typing: Typing, path: string | null, isClosed = false): void => {
    if (!isTyped(typing)) return
    const typed = hasLetters(typing) ? typedInto(columns, path, typing) : null
    onEarly?.(typed === null ? 'not_ready' : { ...typed, isClosed })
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
  const isLost = edit !== null && start === null && waiting === null && !isUnread
  useLayoutEffect(() => {
    if (!isLost) return
    if (opened.current !== edit) tellLost(edit, cells.path, isReady)
    // Nothing was typed for it: as in any cell that is closed to them, they stand in it.
    if (opened.current !== edit && !isTyped(edit)) setEdit(() => null)
    else leave(edit)
  })

  // A row under the list is saved once they are in it no more, wherever they have gone.
  const newRow = record?.isNew === undefined ? null : record
  const newRowNow = useRef(newRow)
  useLayoutEffect(() => {
    newRowNow.current = newRow
  })
  const standsIn = newRow?.id ?? null
  // While a page lies over the table it says that itself. Whoever has gone there is in no new row of the table.
  const isPagedNow = useRef(isPaged)
  useLayoutEffect(() => {
    isPagedNow.current = isPaged
    if (!isPaged) writes?.stand(newRowNow.current)
    else if (newRowNow.current !== null) leave()
  }, [writes, standsIn, isPaged, leave])
  useLayoutEffect(
    () => () => {
      if (!isPagedNow.current) writes?.stand(null)
    },
    [writes],
  )

  // When the row of this cell (`move`) was drawn under them: a key that was pressed before may be heard after it.
  const drawn = useRef({ move: -1, at: 0 })
  useLayoutEffect(() => {
    if (!isUnread) return undefined
    return () => {
      drawn.current = { move, at: now() }
    }
  }, [isUnread, move])

  const use = usedFor(record, placed)
  const isRefused = cells.gone?.isRefused === true
  const refuse: Editing['refuse'] = (event) => {
    if (isRefused) {
      if (event.key === 'Escape') comeBack()
      return true
    }
    const { key, timeStamp, ctrlKey, altKey, metaKey } = event
    const isWriting = writes !== undefined || isComing
    const isEarly = drawn.current.move === move && timeStamp < drawn.current.at
    if (!isWriting || use !== 'open' || !(isUnread || isEarly)) return false
    // Whoever only looks around leaves the table with Tab.
    const isKey = TEXT_KEYS.has(key) || (key === 'Tab' && (isEarly || edit !== null))
    const isText = letterOf(event, event.getModifierState('AltGraph')) !== null
    if (!isText && (!isKey || ctrlKey || altKey || metaKey)) return false
    onEarly?.('row_coming')
    stopKeys(true)
    return true
  }
  /** To where they were refused, and whichever record stands there by now. */
  const comeBack = (): void => {
    onEarly?.(null)
    goTo(Math.min(cells.gone?.row ?? 0, total - 1), cells.path ?? '', false)
  }
  const endRefusal = (): void => {
    if (!isRefused) return
    onEarly?.('row_lost')
    stopKeys(false)
  }
  const page: Editing['page'] = (row) => {
    const isOne = layout.merged && row !== HEADING
    const at = isOne ? seen.rowAt(row) : undefined
    if (at === undefined || onRowPage === undefined || writes?.hasPage(at.id) !== true) return false
    abandon()
    leave()
    onRowPage(at.id)
    return true
  }
  const open: Editing['open'] = (mode, typed = null, isSheet = false) => {
    // What was typed for it already is not to be typed again.
    if (active === null || active.row === HEADING || waits !== null) return
    if (mode === 'fix' && (placed?.parts.length ?? 0) > 1 && page(active.row)) return
    const path = placed?.parts.at(-1)?.path
    if (use !== 'open' || path === undefined) {
      if (use !== 'open') onHint?.(use, move)
      return
    }
    if (isUnread) {
      onEarly?.('not_ready')
      return
    }
    const sheet = isSheet ? ({ isSheet } as const) : {}
    setEdit(() => ({ mode, typed, onward: null, run: path, ...sheet }))
  }

  const abandon = (): void => {
    if (edit === null || start !== null) return
    tellLost(edit, cells.path)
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
    // Of a row that is on its way it opens by itself later, over whatever is touched then.
    const isThere = (isRecord ?? (row === active?.row ? record : seen.rowAt(row))) !== undefined
    const onward = isThere ? ({ isOnward: true } as const) : {}
    const sheet = edit?.isSheet === true ? ({ isSheet: true, ...onward } as const) : {}
    const next = isTaken ? ({ ...typing, mode: 'type', run, ...sheet } as const) : null
    goTo(row, path, false, next, isRecord)
    if (!isTaken) letGo(typing, path, !isOpen)
  }
  /** There is no cell for what was typed after this one. */
  const letGo = (typing: Typing, path: string, isClosed = false): void => {
    if (!isTyped(typing) && typing.isEnd !== true) return
    tellLost(typing, path, isClosed)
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
      // One row up or down, in the column the person began in, and on with typing. What was typed for it already is
      // for the record that stood there then.
      const { record: known } = typing
      const at = known === undefined ? undefined : seen.placeOf(known)
      if (at === null && isTyped(typing)) {
        stay(typing)
        return
      }
      const to = at ?? row + (way === 'below' ? 1 : -1)
      const { run } = edit
      if (to >= total && newRow !== null && addRow(run, typing)) return
      if (to < 0 || to >= total) {
        stay(typing)
        return
      }
      // One that is still on its way is opened when it is there, if nobody types by then.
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
    goTo(Math.min(Math.max(to, 0), total - 1), path, false)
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

  /** The record a key leads to, by what is on screen now; null: its row has not been read. */
  const ledTo = (typing: Typing, way: EditWay): string | null => {
    const from = lastRecord(typing) ?? (record === undefined ? NO_ROW : rowName(record))
    if (way !== 'below' && way !== 'above') return from
    const place = seen.placeOf(from)
    if (place === null) return null
    const to = place + (way === 'below' ? 1 : -1)
    // Past the end of the table there is no cell, also when a row has come there by then.
    if (to < 0 || to >= total) return NO_ROW
    const row = seen.rowAt(to)
    return row === undefined ? null : rowName(row)
  }

  /** The cell is to be opened and cannot be yet: what is typed meanwhile is for it, and for those after it. */
  const onWaiting = (event: KeyboardEvent, typing: EditStart): boolean => {
    const pressed = strokeOf(event, event.getModifierState('AltGraph'))
    if (pressed === null) return false
    const isOnward = typeof pressed === 'object' && 'way' in pressed
    const stroke = isOnward ? { ...pressed, record: ledTo(typing, pressed.way) } : pressed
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
        // Its row is there soon, and it is not to be opened then.
        if (edit !== null) setEdit(() => null)
        return edit !== null || (isReady && writes.forget(record, column))
      default:
        return false
    }
  }
  return {
    ...{ start, waits, end, open, page, abandon, refuse, endRefusal, onKey, step },
    part: start === null ? null : (part ?? null),
    hint: (hint) => {
      onHint?.(hint, move)
    },
  }
}
