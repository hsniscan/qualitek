import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type RefObject,
} from 'react'
import type { CellContext } from './cell-value.ts'
import { bandOver, GridHead } from './GridHead.tsx'
import { GridRowView } from './GridRowView.tsx'
import { columnAside, HEADING, moveBy, rowsInPage } from './keys.ts'
import { drawableRows, HEAD_HEIGHT, rowTop, scrollTo, type GridLayout } from './layout.ts'
import type { RowStore } from './row-store.ts'
import type { GridColumn } from './types.ts'
import { useActiveCell, type ActiveCell } from './use-active-cell.ts'
import { useInSight, viewportOf, type Room } from './use-viewport.ts'

/** What the lines around the table show and do. */
export interface GridNow {
  /** The columns in sight, from the first to before the last. */
  readonly columns: readonly [number, number]
  /** How far the table is scrolled sideways. */
  readonly left: number
  readonly active: ActiveCell | null
  /** The focus is in the table. */
  readonly focused: boolean
}

/** Somebody outside the table chose a column. Another request is another object. */
export interface ColumnRequest {
  readonly path: string
}

export interface GridProps {
  readonly context: CellContext
  /** Of the table as a whole. */
  readonly name: string
  readonly columns: readonly GridColumn[]
  readonly layout: GridLayout
  readonly room: Room
  readonly rowHeight: number
  readonly store: RowStore
  readonly scrollerRef: RefObject<HTMLDivElement | null>
  readonly request: ColumnRequest | null
  readonly onToggle: (group: string) => void
  readonly onNow: (now: GridNow) => void
  /** Ctrl+G, as in a spreadsheet. */
  readonly onJump: () => void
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

const range = (from: number, end: number): readonly number[] =>
  Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i)

/**
 * The table itself (decision 0021, sections 1, 2 and 5): draws the rows and columns in sight and a
 * few more, reads what is missing, and is walked through with the keyboard as one stop of Tab.
 */
export const Grid = memo(function Grid(props: GridProps): ReactElement {
  const { context, name, columns, layout, room, rowHeight, store, scrollerRef, request } = props
  const { onToggle, onNow, onJump } = props
  const seen = useSyncExternalStore(store.subscribe, store.seen)
  const total = drawableRows(seen.total, rowHeight)
  const { inSight, onScroll } = useInSight(layout, room, rowHeight, total)
  const { active, isGone, goTo } = useActiveCell(layout, columns, seen)
  const { drawn, rows, way } = inSight

  const [first, end] = rows
  useEffect(() => {
    store.look({ first, end: Math.max(end, first + 1), way })
  }, [store, first, end, way])
  useEffect(
    () => () => {
      store.leave()
    },
    [store],
  )
  // Another list begins at its top, once its first rows are there.
  const [shown, setShown] = useState(store)
  if (!seen.stale && shown !== store) setShown(store)
  useLayoutEffect(() => {
    if (scrollerRef.current !== null) scrollerRef.current.scrollTop = 0
  }, [shown, scrollerRef])

  const gridRef = useRef<HTMLDivElement>(null)
  const cellRef = useRef<HTMLDivElement>(null)
  // Whether the focus is in the table. An element that is taken away tells of no blur, so the cell
  // that is drawn in its place gets the focus back.
  const holdsFocus = useRef(false)
  const [focused, setFocused] = useState(false)
  // Said only when it changes: every row that goes by would draw what is around the table again.
  const [firstColumn, endColumn] = inSight.columns
  const { left } = inSight
  useEffect(() => {
    onNow({ columns: [firstColumn, endColumn], left, active, focused })
  }, [onNow, firstColumn, endColumn, left, active, focused])
  const move = active?.move
  const place = active === null ? null : `${String(active.row)} ${active.record?.id ?? ''}`
  const at = active?.column
  useLayoutEffect(() => {
    if (!holdsFocus.current) return
    const target = place === null ? gridRef.current : cellRef.current
    if (document.activeElement !== target) target?.focus({ preventScroll: true })
  }, [move, place, at, isGone])

  // Only a move brings the cell into sight: a list that changes leaves the person where they look.
  const moved = useRef(move)
  useLayoutEffect(() => {
    if (move === moved.current || active === null) return
    moved.current = move
    const element = scrollerRef.current
    if (element === null) return
    const { top, left } = scrollTo(layout, viewportOf(element), rowHeight, active, active.first)
    if (top !== element.scrollTop) element.scrollTop = top
    if (left !== element.scrollLeft) element.scrollLeft = left
  }, [move, active, layout, rowHeight, scrollerRef])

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
    if (request !== null) goTo(active?.row ?? first, request.path, true)
  }
  useLayoutEffect(() => {
    if (request === null) return
    holdsFocus.current = true
    cellRef.current?.focus({ preventScroll: true })
  }, [request])

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() === 'g' && event.ctrlKey && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      onJump()
      return
    }
    const from = active ?? { row: Math.max(first - 1, HEADING), column: 0 }
    const column = layout.columns[from.column]
    if (event.key === ' ' && from.row === HEADING && column !== undefined) {
      event.preventDefault()
      const band = bandOver(layout, column)
      if (band !== undefined && band.open !== null) onToggle(band.id)
      return
    }
    const view = viewportOf(scrollerRef.current)
    const extent = {
      rows: total,
      columns: layout.columns.length,
      page: rowsInPage(view.height, rowHeight),
    }
    const to = moveBy(event, from, extent, (side) => columnAside(layout, view, firstColumn, side))
    if (to === null) return
    event.preventDefault()
    goToPlace(to.row, to.column, event.altKey)
  }

  /** Not on the press: text that is being selected must not be drawn anew under the pointer. */
  const onClick = (event: MouseEvent): void => {
    const cell = cellOf(event.target)
    if (cell === null || window.getSelection()?.isCollapsed === false) return
    holdsFocus.current = true
    goToPlace(cell.row, cell.column)
  }

  const onFocus = (event: FocusEvent): void => {
    holdsFocus.current = true
    setFocused(true)
    // Reached with Tab: the first row in sight, not a table as a whole.
    if (
      event.target === gridRef.current &&
      active === null &&
      !isGone &&
      isByKeyboard(event.target)
    ) {
      goToPlace(total === 0 ? HEADING : first, 0)
    }
  }
  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    if (!event.target.isConnected) return
    if (next instanceof Node && gridRef.current?.contains(next) === true) return
    holdsFocus.current = false
    setFocused(false)
  }

  const activeRow = active === null || active.row === HEADING ? null : active
  // Empty lines say that something is coming; a white page would say that there is nothing.
  const isUnread = total === 0 && seen.counted === null && !seen.failed
  const inWindow = range(drawn.firstRow, drawn.endRow)
  // The active row is drawn wherever the table is scrolled to: the focus is in it.
  const rowsDrawn =
    activeRow === null || inWindow.includes(activeRow.row)
      ? inWindow
      : [...inWindow, activeRow.row].toSorted((one, other) => one - other)
  const common = {
    ...{ context, layout, rowHeight },
    firstColumn: drawn.firstColumn,
    endColumn: drawn.endColumn,
  }
  return (
    <div
      ref={scrollerRef}
      className={['grid-scroller', ...(layout.merged ? ['is-merged'] : [])].join(' ')}
      style={{ '--grid-row': `${String(rowHeight)}px` } as CSSProperties}
      onScroll={(event) => {
        onScroll(event.currentTarget)
      }}
    >
      <div
        ref={gridRef}
        role="grid"
        aria-label={name}
        aria-readonly="true"
        aria-rowcount={typeof seen.counted === 'number' ? seen.total + 1 : -1}
        aria-colcount={layout.columns.length}
        aria-busy={seen.stale || isUnread}
        tabIndex={active === null ? 0 : -1}
        className={['grid', ...(seen.stale ? ['is-stale'] : [])].join(' ')}
        style={{ width: layout.frozenWidth + layout.scrollWidth }}
        onKeyDown={onKeyDown}
        onClick={onClick}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <GridHead
          {...{ context, layout, cellRef, onToggle }}
          firstColumn={drawn.firstColumn}
          endColumn={drawn.endColumn}
          active={active?.row === HEADING ? active.column : null}
        />
        <div
          className="grid-body"
          role="rowgroup"
          style={{
            height: isUnread ? Math.max(0, room.height - HEAD_HEIGHT) : rowTop(total, rowHeight),
          }}
        >
          {layout.edges.map((left) => (
            <i
              key={left}
              role="presentation"
              className="grid-line"
              style={{ left: layout.frozenWidth + left }}
            />
          ))}
          {rowsDrawn.map((row) => {
            const isActive = row === activeRow?.row
            const record = isActive ? activeRow.record : seen.rowAt(row)
            return (
              // By the record: whatever comes in above it, its cells stay the same elements.
              <GridRowView
                key={record?.id ?? `at ${String(row)}`}
                {...common}
                row={row}
                record={record}
                active={isActive ? activeRow.column : null}
                cellRef={isActive ? cellRef : undefined}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
})

/** A browser that cannot say so takes the way that shows more. */
function isByKeyboard(element: Element): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}
