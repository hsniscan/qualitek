import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement,
  type RefObject,
} from 'react'
import type { CellContext } from './cell-value.ts'
import type { SortChoice } from './filters/query.ts'
import { GridBody } from './GridBody.tsx'
import { GridHead } from './GridHead.tsx'
import { HEADING } from './keys.ts'
import {
  drawableRows,
  HEAD_HEIGHT,
  rowTop,
  scrollTo,
  type BandAt,
  type GridLayout,
} from './layout.ts'
import type { MenuAt } from './row-acts.ts'
import type { OpenCard } from './row-card.ts'
import type { RowsSeen, RowStore } from './row-store.ts'
import { isWritten } from './cell-use.ts'
import type { GridColumn, GridRow } from './types.ts'
import { useSteadyRows } from './use-steady-rows.ts'
import { useActiveCell, type ActiveCell, type ActiveCells } from './use-active-cell.ts'
import { useEditing } from './use-editing.ts'
import { useGridInput } from './use-grid-input.ts'
import { useKeptFocus } from './use-kept-focus.ts'
import { useReturn, type WasInRef } from './use-return.ts'
import { useInSight, viewportOf, type InSight, type Room } from './use-viewport.ts'
import type { Way } from './write/steps.ts'
import type { Early, EditStart, GridWrites, Hint, Mark } from './writing.ts'

/** What the lines around the table show and do. */
export interface GridNow {
  /** The columns in sight, from the first to before the last. */
  readonly columns: readonly [number, number]
  /** How far the table is scrolled sideways. */
  readonly left: number
  readonly active: ActiveCell | null
  /** The focus is in the table. */
  readonly focused: boolean
  /** A row in sight has not been read. */
  readonly isMissing: boolean
  /** The cell that is spoken of under the table (`mark`) is not in sight. */
  readonly isMarkAside: boolean
}

/** Somebody outside the table chose a column. Another request is another object. */
export interface ColumnRequest {
  readonly path: string
  /** By itself, for where it stands changes with the list; left out: the row they are at. */
  readonly record?: GridRow
  /** The cell is opened there. */
  readonly edit?: EditStart
  /** Its row is still looked for: into the table, and on none of its cells yet. */
  readonly isLater?: true
  /** A place in the list, for whoever goes through the rows from beside the table: the focus stays where it is. */
  readonly row?: number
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
  readonly sort: SortChoice | null
  /** A heading that can be put in order was pressed; undefined: none can. */
  readonly onSort: ((path: string) => void) | undefined
  /** Undefined: this person writes nothing here, or what it takes is still on its way. */
  readonly writes?: GridWrites | undefined
  /** What it takes is on its way. */
  readonly isWriteComing?: boolean | undefined
  /** Kept by whoever draws the table anew: the person was in it when it was taken away. */
  readonly wasInRef?: WasInRef | undefined
  /** A cell that is spoken of under the table. */
  readonly mark?: Mark | null
  /** What "Undo" and "Redo" under the table do: put there by the table, which knows what is being typed. */
  readonly stepRef?: RefObject<((way: Way) => void) | null>
  readonly onHint?: ((hint: Hint, move: number) => void) | undefined
  readonly onEarly?: ((early: Early | null) => void) | undefined
  /** The page of a new row lies over the table: only that says which row the person is in. */
  readonly isPaged?: boolean
  /** Opens that page. */
  readonly onRowPage?: ((record: string) => void) | undefined
  /** The menu of a row is asked for; left out: there is none, and that of the browser stays. */
  readonly onRowMenu?: ((record: GridRow | undefined, at: MenuAt) => void) | undefined
  /** Opens the card of a row, and keeps its identity; null: there is none. */
  readonly onCard?: OpenCard | null
  /** The record whose card is open beside the table; null: none is. */
  readonly inCard?: string | null
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null

/**
 * The table itself (decision 0021, sections 1, 2 and 5): draws the rows and columns in sight and a
 * few more, reads what is missing, and is walked through with the keyboard as one stop of Tab.
 */
export const Grid = memo(function Grid(props: GridProps): ReactElement {
  const { context, name, columns, layout, room, rowHeight, store, scrollerRef, onToggle } = props
  const { writes, onHint, onEarly, isWriteComing: isComing = false } = props
  useSyncExternalStore(writes?.subscribe ?? NEVER, writes?.seen ?? NOTHING)
  const marksLocked = useMemo(() => isWritten(columns), [columns])
  const seen = useSyncExternalStore(store.subscribe, store.seen)
  const total = drawableRows(seen.total, rowHeight)
  const band = seen.newRows.length === 0 ? null : seen.listed
  const { inSight, onScroll } = useInSight(layout, room, rowHeight, total, band)
  const cells = useActiveCell(layout, columns, seen)
  const { active } = cells
  // Another list begins at its top, once its first rows are there.
  const [shown, setShown] = useState(store)
  if (!seen.stale && shown !== store) setShown(store)
  useReading(store, inSight, shown, scrollerRef)

  const editing = useEditing({
    ...{ writes, isComing, cells, columns, layout, seen, total, onHint, onEarly },
    ...{ isPaged: props.isPaged === true, onRowPage: props.onRowPage },
  })
  const focus = useKeptFocus(cellKey(cells, layout, editing.start !== null))
  const { gridRef, cellRef, focused } = focus
  const { stepRef, mark = null } = props
  useLayoutEffect(() => {
    if (stepRef !== undefined) stepRef.current = editing.step
  })
  const isMarkAside = mark !== null && !isInSight(mark, { layout, seen, inSight })
  useTelling(props.onNow, { inSight, active, focused, seen, total, isMarkAside })
  useReturn({
    ...{ wasInRef: props.wasInRef, gridRef, canWrite: marksLocked },
    onBack: (was) => {
      if (marksLocked) onEarly?.('no_cell')
      else if (was === 'writing') onEarly?.('no_right')
    },
  })
  const { input, isPressing } = useGridInput({
    ...{ ...props, cells, seen, inSight, total, focus, editing },
  })
  useSteadyRows({ scrollerRef, seen, rowHeight, band, active, onScroll })
  useScrollToMove(isPressing ? null : active, layout, { rowHeight, band }, scrollerRef)
  useKeptInSight(active?.row ?? null, { rowHeight, band }, room.height, scrollerRef)

  // Empty lines say that something is coming; a white page would say that there is nothing.
  const isUnread = total === 0 && seen.counted === null && seen.failed === false
  const { drawn } = inSight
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
        aria-readonly={!marksLocked}
        aria-rowcount={typeof seen.counted === 'number' ? seen.total + 1 : -1}
        aria-colcount={layout.columns.length}
        aria-busy={seen.stale || isUnread}
        tabIndex={active === null ? 0 : -1}
        className={['grid', ...(seen.stale ? ['is-stale'] : [])].join(' ')}
        style={{ width: layout.frozenWidth + layout.scrollWidth }}
        {...input}
        onBlur={(event) => {
          if (!focus.onBlur(event)) return
          editing.abandon()
          editing.endRefusal()
        }}
      >
        <GridHead
          {...{ context, layout, cellRef, onToggle }}
          sort={props.sort}
          canSort={props.onSort !== undefined}
          firstColumn={drawn.firstColumn}
          endColumn={drawn.endColumn}
          active={active?.row === HEADING ? active.column : null}
        />
        <GridBody
          {...{ context, layout, rowHeight, band, drawn, total, seen, active, cellRef }}
          {...{ writes, marksLocked, editing }}
          onCard={props.onCard ?? null}
          inCard={props.inCard ?? null}
          unread={isUnread ? Math.max(0, room.height - HEAD_HEIGHT) : null}
        />
      </div>
    </div>
  )
})

/** Which element somebody stands on: another record, place or column is another one. */
function cellKey({ active }: ActiveCells, { columns }: GridLayout, isOpen: boolean): string | null {
  if (active === null) return null
  const { row, record, column, move } = active
  // By its name and not its number: frozen columns that become one keep the number.
  return [move, row, record?.id, columns[column]?.id, isOpen ? 'open' : ''].join(' ')
}

/** Tells the store what is on screen, and starts at the top of another list. */
function useReading(
  store: RowStore,
  { rows: [first, end], way }: InSight,
  shown: RowStore,
  scrollerRef: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    store.look({ first, end: Math.max(end, first + 1), way })
  }, [store, first, end, way])
  useEffect(
    () => () => {
      store.leave()
    },
    [store],
  )
  useLayoutEffect(() => {
    if (scrollerRef.current !== null) scrollerRef.current.scrollTop = 0
  }, [shown, scrollerRef])
}

interface Told {
  readonly inSight: InSight
  readonly active: ActiveCell | null
  readonly focused: boolean
  readonly seen: RowsSeen
  readonly total: number
  readonly isMarkAside: boolean
}

/** Its row and its column are both on the screen. */
function isInSight(
  { record, path }: Mark,
  {
    layout,
    seen,
    inSight,
  }: { readonly layout: GridLayout; readonly seen: RowsSeen; readonly inSight: InSight },
): boolean {
  const row = seen.placeOf(record)
  const column = layout.columns.findIndex(({ parts }) => parts.some((part) => part.path === path))
  if (row === null || column === -1) return false
  const [first, end] = inSight.rows
  const [firstColumn, endColumn] = inSight.columns
  const isAcross = column < layout.frozenCount || (column >= firstColumn && column < endColumn)
  return isAcross && row >= first && row < end
}

/** Said only when it changes: every row that goes by would draw what is around the table again. */
function useTelling(onNow: GridProps['onNow'], told: Told): void {
  const { inSight, active, focused, seen, total, isMarkAside } = told
  const [firstColumn, endColumn] = inSight.columns
  const [first, end] = inSight.rows
  const { left } = inSight
  const isMissing =
    total === 0 ||
    Array.from({ length: end - first }, (_, i) => seen.rowAt(first + i)).includes(undefined)
  useEffect(() => {
    onNow({ columns: [firstColumn, endColumn], left, active, focused, isMissing, isMarkAside })
  }, [onNow, firstColumn, endColumn, left, active, focused, isMissing, isMarkAside])
}

/**
 * The table has become lower, as when the list of what was not saved opens under it: the row somebody stands in does
 * not go behind that. Rows that are typed always stand at its lower edge.
 */
function useKeptInSight(
  row: number | null,
  { rowHeight, band }: { readonly rowHeight: number; readonly band: BandAt },
  height: number,
  scrollerRef: RefObject<HTMLDivElement | null>,
): void {
  const before = useRef(height)
  useLayoutEffect(() => {
    const [was, element] = [before.current - HEAD_HEIGHT, scrollerRef.current]
    before.current = height
    if (row === null || row === HEADING || element === null || height - HEAD_HEIGHT >= was) return
    const end = rowTop(row, rowHeight, band) + rowHeight
    const isInSight = end > element.scrollTop && end <= element.scrollTop + was
    const over = end - element.scrollTop - (height - HEAD_HEIGHT)
    if (isInSight && over > 0) element.scrollTop += over
  }, [row, rowHeight, band, height, scrollerRef])
}

/** Only a move brings the cell into sight: a list that changes leaves the person where they look. */
function useScrollToMove(
  active: ActiveCell | null,
  layout: GridLayout,
  { rowHeight, band }: { readonly rowHeight: number; readonly band: BandAt },
  scrollerRef: RefObject<HTMLDivElement | null>,
): void {
  const move = active?.move
  const moved = useRef(move)
  useLayoutEffect(() => {
    if (move === moved.current || active === null) return
    moved.current = move
    const element = scrollerRef.current
    if (element === null) return
    const view = viewportOf(element)
    const { top, left } = scrollTo(layout, view, rowHeight, active, active.first, band)
    if (top !== element.scrollTop) element.scrollTop = top
    if (left !== element.scrollLeft) element.scrollLeft = left
  }, [move, active, layout, rowHeight, band, scrollerRef])
}
