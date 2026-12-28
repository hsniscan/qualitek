import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'
import type { ColumnRequest } from './Grid.tsx'
import { bandOver, sortedBy } from './GridHead.tsx'
import {
  columnAside,
  HEADING,
  isCardKey,
  isMenuKey,
  isOfBrowser,
  moveBy,
  rowsInPage,
  type Cell,
} from './keys.ts'
import { isInEditor, isLed, lead, writeOpen } from './lead.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import type { RowsSeen } from './row-store.ts'
import { isStanding, type MenuAt } from './row-acts.ts'
import { rowName } from './row-name.ts'
import type { GridColumn, GridRow } from './types.ts'
import { standsOn, type ActiveCells } from './use-active-cell.ts'
import type { Editing } from './use-editing.ts'
import type { KeptFocus } from './use-kept-focus.ts'
import { useGridPress, type GridPress } from './use-grid-press.ts'
import { viewportOf, type InSight } from './use-viewport.ts'
import type { Early, GridWrites } from './writing.ts'

export interface GridInputOptions {
  readonly columns: readonly GridColumn[]
  readonly layout: GridLayout
  readonly seen: RowsSeen
  readonly rowHeight: number
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly request: ColumnRequest | null
  readonly onToggle: (group: string) => void
  readonly onSort: ((path: string) => void) | undefined
  readonly onJump: () => void
  readonly cells: ActiveCells
  readonly inSight: InSight
  readonly total: number
  readonly focus: KeptFocus
  readonly editing: Editing
  /** Null: they have chosen another cell. */
  readonly onEarly?: ((early: Early | null) => void) | undefined
  /** As in GridProps. */
  readonly onRowMenu?: ((record: GridRow | undefined, at: MenuAt) => void) | undefined
  /** As in GridProps. */
  readonly onCard?: ((record: GridRow) => void) | null
  readonly writes?: GridWrites | undefined
}

export interface GridInput extends Pick<
  GridPress,
  'onClick' | 'onDoubleClick' | 'onPointerDown' | 'onContextMenu'
> {
  readonly onKeyDownCapture: (event: KeyboardEvent) => void
  readonly onKeyDown: (event: KeyboardEvent) => void
  readonly onFocus: (event: FocusEvent) => void
}
export interface GridInputs {
  readonly input: GridInput
  /** The mouse button is down: what lies under it stays there. */
  readonly isPressing: boolean
}

/** Where a key leads from: the cell, the place of a record that has gone, or the first row in sight. */
function startOf({ active, gone }: ActiveCells, first: number, total: number, key: string): Cell {
  if (active !== null) return active
  // What was under it stands in its place now, and is the next one down.
  if (gone !== null && gone.row < total)
    return key === 'ArrowDown' ? { ...gone, row: gone.row - 1 } : gone
  return { row: Math.max(first - 1, HEADING), column: 0 }
}

/** What the mouse and the keys do in the table (decision 0021, section 5). */
export function useGridInput(options: GridInputOptions): GridInputs {
  const { layout, rowHeight, scrollerRef, request, onToggle, onJump, cells, inSight, total } =
    options
  const { seen } = options
  const sortBy = (heading: PlacedColumn | undefined): void => {
    const path = heading && sortedBy(heading)
    if (path !== undefined) options.onSort?.(path)
  }
  const { goTo, leave, active, gone } = cells
  const { editing, onEarly } = options
  const { gridRef, cellRef, hold } = options.focus
  const { onRowMenu } = options
  const [first] = inSight.rows

  /** The person chooses another cell: what waits for the one before is let go of, and only that is still said. */
  const letGoBefore = (): void => {
    editing.endRefusal()
    onEarly?.(null)
    editing.abandon()
  }
  const goToPlace = (row: number, column: number, isFirst = false): void => {
    const path = layout.columns[column]?.parts.at(-1)?.path
    if (path === undefined) return
    letGoBefore()
    // Along their own row it is the record they see there, also when its page is not: by now they may have let it go.
    goTo(row, path, isFirst, null, row === active?.row ? active.record : undefined)
  }

  // Chosen outside the table, and the same choice: a column, or a cell of the list of those that were not saved.
  const answered = useRef(request)
  useLayoutEffect(() => {
    if (request === null || request === answered.current) return
    answered.current = request
    const { path, record, edit = null, isLater = false } = request
    if (request.row !== undefined) {
      // Where the focus is they stay, and go on from there.
      letGoBefore()
      goTo(request.row, path, false)
      return
    }
    // One that has gone by now stands nowhere: they lose it.
    const row =
      record === undefined
        ? (active?.row ?? first)
        : (seen.placeOf(rowName(record)) ?? standsOn(active, record) ?? total)
    const isThere = edit !== null && active?.row === row && active.path === path
    if (isThere && editing.start !== null) {
      // It is open already, as with a double click: its box stays what it is, with the focus and the text in it.
      // Written now, that may be half of what is being typed.
      letGoBefore()
      hold()
      goTo(row, path, true, editing.start)
      return
    }
    writeOpen()
    letGoBefore()
    hold()
    if (isLater) leave()
    else goTo(row, path, true, edit)
    // The cell has the focus once it is drawn (use-kept-focus.ts).
    lead(gridRef.current)
  })

  /** Under the cell they are in, as far as that is in sight. */
  const atCell = (): MenuAt => {
    const cell = (cellRef.current ?? gridRef.current)?.getBoundingClientRect()
    const room = scrollerRef.current?.getBoundingClientRect()
    if (cell === undefined || room === undefined) return { x: 0, y: 0, top: 0, isByKey: true }
    const within = (at: number, from: number, to: number): number =>
      Math.min(Math.max(at, from), Math.max(from, to))
    return {
      x: within(cell.left, room.left, room.right),
      y: within(cell.bottom, room.top, room.bottom),
      top: within(cell.top, room.top, room.bottom),
      isByKey: true,
    }
  }
  const press = useGridPress({ ...options, hold, sortBy, goToPlace, onRowMenu, atCell })
  const { onClick, onDoubleClick, onPointerDown, onContextMenu } = press
  const onKeyDownCapture = (event: KeyboardEvent): void => {
    if (!editing.refuse(event)) return
    press.goOn()
    event.stopPropagation()
    if (!isOfBrowser(event, event.getModifierState('AltGraph'))) event.preventDefault()
  }
  // Beside the table, also on a button that leaves the focus where it is.
  const isRefused = gone?.isRefused === true
  const { endRefusal } = editing
  useLayoutEffect(() => {
    if (!isRefused) return undefined
    const onDown = ({ target }: Event): void => {
      if (!(target instanceof Node && scrollerRef.current?.contains(target))) endRefusal()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
    }
  })
  const onKeyDown = (event: KeyboardEvent): void => {
    press.goOn()
    if (event.key.toLowerCase() === 'g' && event.ctrlKey && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      onJump()
      return
    }
    if (isMenuKey(event)) {
      // In a heading and in an open cell it is the browser's.
      const isRow = active !== null && active.row !== HEADING && !isInEditor(event.target)
      if (onRowMenu === undefined || !isRow) return
      event.preventDefault()
      if (!event.repeat) onRowMenu(active.record, atCell())
      return
    }
    if (isCardKey(event) && options.onCard != null && editing.waits === null) {
      event.preventDefault()
      const record = active === null || active.row === HEADING ? undefined : active.record
      if (event.repeat || record === undefined || !isStanding(record, options.writes)) return
      writeOpen()
      options.onCard(record)
      return
    }
    if (editing.onKey(event)) {
      event.preventDefault()
      return
    }
    const from = startOf(cells, first, total, event.key)
    const column = layout.columns[from.column]
    if (event.key === ' ' && from.row === HEADING && column !== undefined) {
      event.preventDefault()
      const band = bandOver(layout, column)
      if (band !== undefined && band.open !== null) onToggle(band.id)
      return
    }
    if (event.key === 'Enter' && active?.row === HEADING && !event.repeat) {
      event.preventDefault()
      sortBy(column)
      return
    }
    const view = viewportOf(scrollerRef.current)
    const extent = {
      rows: total,
      columns: layout.columns.length,
      page: rowsInPage(view.height, rowHeight),
    }
    const to = moveBy(event, from, extent, (side) =>
      columnAside(layout, view, inSight.columns[0], side),
    )
    if (to === null) return
    event.preventDefault()
    // One screen aside and the beginning of the row are places to look at, not only a cell.
    goToPlace(to.row, to.column, event.altKey || event.key === 'Home')
  }

  const onFocus = (event: FocusEvent): void => {
    options.focus.onFocus()
    if (isLed()) return
    // Reached with Tab: the first row in sight, not a table as a whole.
    const isBare = event.target === gridRef.current && active === null && gone === null
    if (isBare && isByKeyboard(event.target)) goToPlace(total === 0 ? HEADING : first, 0)
  }
  const input = {
    ...{ onKeyDownCapture, onKeyDown, onFocus },
    ...{ onClick, onDoubleClick, onPointerDown, onContextMenu },
  }
  return { input, isPressing: press.isDown }
}

/** A browser that cannot say so takes the way that shows more. */
function isByKeyboard(element: Element): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}
