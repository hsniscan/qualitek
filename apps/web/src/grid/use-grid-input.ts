import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import type { ColumnRequest } from './Grid.tsx'
import { bandOver, sortedBy } from './GridHead.tsx'
import { columnAside, HEADING, moveBy, rowsInPage, type Cell } from './keys.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import type { ActiveCells } from './use-active-cell.ts'
import type { Editing } from './use-editing.ts'
import type { KeptFocus } from './use-kept-focus.ts'
import { viewportOf, type InSight } from './use-viewport.ts'

export interface GridInputOptions {
  readonly layout: GridLayout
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
  /** Led back into the table, and to none of its cells. */
  readonly isLed: RefObject<boolean>
}

export interface GridInput {
  readonly onKeyDown: (event: KeyboardEvent) => void
  readonly onClick: (event: MouseEvent) => void
  readonly onDoubleClick: (event: MouseEvent) => void
  readonly onPointerDown: (event: PointerEvent) => void
  readonly onFocus: (event: FocusEvent) => void
}

/** The cell something happened in, by what is written on it. */
function cellOf(target: EventTarget): { readonly row: number; readonly column: number } | null {
  if (!(target instanceof Element)) return null
  const column = target.closest<HTMLElement>('[data-column]')?.dataset['column']
  const row = target.closest<HTMLElement>('[data-row]')?.dataset['row']
  return column === undefined || row === undefined
    ? null
    : { row: Number(row), column: Number(column) }
}

/** In the box of an open cell, or in what belongs to it, a press means what it means in any box. */
const isInEditor = (target: EventTarget): boolean =>
  target instanceof Element && target.closest('[data-editor]') !== null

/** Where a key leads from: the cell, the place of a record that has gone, or the first row in sight. */
function startOf({ active, gone }: ActiveCells, first: number, total: number, key: string): Cell {
  if (active !== null) return active
  // What was under it stands in its place now, and is the next one down.
  if (gone !== null && gone.row < total)
    return key === 'ArrowDown' ? { ...gone, row: gone.row - 1 } : gone
  return { row: Math.max(first - 1, HEADING), column: 0 }
}

/** What the mouse and the keys do in the table (decision 0021, section 5). */
export function useGridInput(options: GridInputOptions): GridInput {
  const { layout, rowHeight, scrollerRef, request, onToggle, onJump, cells, inSight, total } =
    options
  const sortBy = (heading: PlacedColumn | undefined): void => {
    const path = heading && sortedBy(heading)
    if (path !== undefined) options.onSort?.(path)
  }
  const { goTo, active, gone } = cells
  const { editing } = options
  const isTouch = useRef(false)
  const { gridRef, cellRef, hold } = options.focus
  const [first] = inSight.rows

  const goToPlace = useCallback(
    (row: number, column: number, isFirst = false) => {
      const path = layout.columns[column]?.parts.at(-1)?.path
      if (path !== undefined) goTo(row, path, isFirst)
    },
    [layout, goTo],
  )

  const [answered, setAnswered] = useState(request)
  if (request !== answered) {
    setAnswered(request)
    if (request !== null) {
      const { row = active?.row ?? first, path, edit = null } = request
      goTo(row, path, true, edit)
    }
  }
  useLayoutEffect(() => {
    if (request === null) return
    hold()
    const cell = cellRef.current
    ;(cell?.querySelector<HTMLElement>('[data-editor]') ?? cell)?.focus({ preventScroll: true })
  }, [request, hold, cellRef])

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() === 'g' && event.ctrlKey && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      onJump()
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

  /** Not on the press: text that is being selected must not be drawn anew under the pointer. */
  const onClick = (event: MouseEvent): void => {
    if (isInEditor(event.target)) return
    const cell = cellOf(event.target)
    if (cell === null || window.getSelection()?.isCollapsed === false) return
    hold()
    // A finger has no double click: pressed once more, the cell is opened.
    if (isTouch.current && cell.row === active?.row && cell.column === active.column) {
      editing.open('fix')
      return
    }
    // Pressed once more, the cell that waits to be opened is still that cell.
    const isSame = cell.row === active?.row && cell.column === active.column
    if (isSame && editing.waits !== null) return
    editing.abandon()
    goToPlace(cell.row, cell.column)
    if (cell.row === HEADING) sortBy(layout.columns[cell.column])
  }

  const onDoubleClick = (event: MouseEvent): void => {
    const cell = isInEditor(event.target) ? null : cellOf(event.target)
    if (cell === null || cell.row !== active?.row || cell.column !== active.column) return
    // The word under the pointer was selected by the first press.
    window.getSelection()?.removeAllRanges()
    editing.open('fix')
  }
  const onPointerDown = (event: PointerEvent): void => {
    isTouch.current = event.pointerType === 'touch'
  }

  const onFocus = (event: FocusEvent): void => {
    options.focus.onFocus()
    if (options.isLed.current) return
    // Reached with Tab: the first row in sight, not a table as a whole.
    const isBare = event.target === gridRef.current && active === null && gone === null
    if (isBare && isByKeyboard(event.target)) goToPlace(total === 0 ? HEADING : first, 0)
  }
  return { onKeyDown, onClick, onDoubleClick, onPointerDown, onFocus }
}

/** A browser that cannot say so takes the way that shows more. */
function isByKeyboard(element: Element): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}
