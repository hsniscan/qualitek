import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { useTabReturn } from '../ui/use-tab-return.ts'
import type { CellContext } from './cell-value.ts'
import {
  arrangedColumns,
  asShared,
  hiddenColumns,
  withGroup,
  withShown,
  type Arrangement,
} from './columns/arrangement.ts'
import { ColumnsPanel, UnsavedNote, type ColumnsOpen } from './columns/ColumnsPanel.tsx'
import type { SortChoice } from './filters/query.ts'
import { isByFinger } from './by-finger.ts'
import { Grid, type ColumnRequest, type GridNow } from './Grid.tsx'
import { columnAside } from './keys.ts'
import { LaterNote } from './LaterNote.tsx'
import { foldedGroups, layoutOf, rowTop } from './layout.ts'
import { writeOpen } from './lead.ts'
import type { RowActs } from './row-acts.ts'
import { OpenHistory } from './row-history.ts'
import type { RowCard } from './row-card.ts'
import { RowHistoryButton } from './RowHistoryButton.tsx'
import { newName } from './row-name.ts'
import { createRowStore } from './row-store.ts'
import { keepFocus, StatusRow } from './StatusRow.tsx'
import type { GridView, RowSource } from './types.ts'
import { NOTHING_TYPED, wayOf } from './typing.ts'
import type { WasInRef } from './use-return.ts'
import { useKeptPlace, type GridPlace } from './use-kept-place.ts'
import { useRowCard } from './use-row-card.ts'
import { useRowHeight } from './use-row-height.ts'
import { useRowMenu } from './use-row-menu.tsx'
import { useRowPage, type RowPageKeeper } from './use-row-page.tsx'
import { useRoom, viewportOf } from './use-viewport.ts'
import { useWriting } from './use-writing.tsx'
import type { Way } from './write/steps.ts'
import type { GridWrites, TypedEarly } from './writing.ts'

export interface NewRowProps {
  /** What one of the records is called. */
  readonly name: string
  /** The columns of which it shows a single value, each with that. */
  readonly given: Readonly<Record<string, unknown>>
}

export interface GridPanelProps {
  readonly t: Translate
  readonly locale: Locale
  readonly view: GridView
  /** The rows of one list; another filter or order is another source. */
  readonly source: RowSource
  /** At the start of the row over the table: search and filters. */
  readonly tools?: ReactNode
  /** Beside the way to the columns: what shows records that are not in the table. */
  readonly beside?: ReactNode
  /** At its end: what adds to the table. */
  readonly actions?: ReactNode
  /** Between that row and the table; it keeps its own height, so that the rows stay where they are. */
  readonly notice?: ReactNode
  /** A row can be added under it; null: not by this person, or not here. */
  readonly newRow?: NewRowProps | null
  /** A window lies over the table, and over the page of a new row. */
  readonly isCovered?: boolean
  /** Under what is said where it has no rows yet. */
  readonly start?: ReactNode
  /** Another number: rows were added, and what is on screen is read again. */
  readonly added?: number
  /** Another number: the program wrote into the records; they are read again where they stand. */
  readonly written?: number
  /** What the table is for: said where it has no rows yet. */
  readonly about?: string | null
  /** The order somebody chose; null: that of the table itself. */
  readonly sort?: SortChoice | null
  /** Without it no heading is there to be pressed. */
  readonly onSort?: (path: string) => void
  /** Takes the search and the filters away; null: there are none, and no rows means that there are none. */
  readonly onClear?: (() => void) | null
  /** Where to begin; read once. */
  readonly place?: GridPlace
  readonly onPlace?: (place: GridPlace) => void
  /** How this person has arranged the table; read once. */
  readonly arrangement?: Arrangement
  /** Told of every change of it, to keep it. */
  readonly onArrange?: (arrangement: Arrangement) => void
  /** Told of how the table stands on the screen: as it is drawn first, and after every change. */
  readonly onArranged?: (arrangement: Arrangement) => void
  /** Tries again to keep the last change; null: it was kept. */
  readonly onKeepAgain?: (() => void) | null
  /** Undefined: this person writes nothing here, or what it takes is still on its way. */
  readonly writes?: GridWrites | undefined
  /** What it takes is on its way. */
  readonly isWriteComing?: boolean
  /** As in GridProps. */
  readonly wasInRef?: WasInRef
  /** As in RowPageOptions. */
  readonly pageKeeper?: RowPageKeeper
  /** What was typed here and is in no cell, for whoever lets the person go from here. */
  readonly looseRef?: RefObject<TypedEarly | null>
  /** Shows the record with this number, whatever the filters are; null: there is no search. */
  readonly onFind?: ((key: string) => void) | null
  /** The card of a row, beside the table, with its history. Left out: none is opened from here. */
  readonly card?: RowCard | undefined
  /** What can be done with a row, beside looking at its history; left out: nothing. */
  readonly rowActs?: RowActs | undefined
  /** Changes the table for everybody; `path`: the column they are at. Left out: this person does not. */
  readonly onDesign?: ((path: string | null) => void) | undefined
  /** A column they are to be led to, once it is there; null: none. `onLed` is told then. */
  readonly leadTo?: string | null
  readonly onLed?: () => void
}

/** A card takes a part of the room; also when it is gone, until the table has heard how wide it is by that. */
function useSharedRoom(isBeside: boolean, width: number): boolean {
  const [sharedAt, setSharedAt] = useState<number | null>(null)
  const now = isBeside || sharedAt === width ? width : null
  if (now !== sharedAt) setSharedAt(now)
  return now !== null
}

const NOTHING_GIVEN: NewRowProps['given'] = {}

/** A record table with what stands around it: the way to a column over it, where one is under it. */
export function GridPanel(props: GridPanelProps): ReactElement {
  const { t, locale, view, source, tools, actions, start, added = 0, about = null } = props
  const { notice, written = 0 } = props
  const { sort = null, onSort, onClear = null, place, onPlace, onArrange, onKeepAgain } = props
  const { writes, onFind = null, newRow = null } = props
  const { onDesign, leadTo = null, onLed, onArranged } = props
  const { lists, doubts } = view
  const context = useMemo<CellContext>(
    () => ({ t, locale, lists, doubts }),
    [t, locale, lists, doubts],
  )
  const scrollerRef = useRef<HTMLDivElement>(null)
  const room = useRoom(scrollerRef)

  const [arrangement, setArrangement] = useState(() => props.arrangement ?? asShared(view.columns))
  const arrange = useCallback(
    (next: Arrangement): void => {
      setArrangement(next)
      onArrange?.(next)
    },
    [onArrange],
  )
  useEffect(() => {
    onArranged?.(arrangement)
  }, [arrangement, onArranged])
  const columns = useMemo(
    () => arrangedColumns(view.columns, arrangement),
    [view.columns, arrangement],
  )
  const open = useMemo(() => new Set(arrangement.open), [arrangement.open])
  const folded = useMemo(() => foldedGroups(view.columns, open), [view.columns, open])
  // Beside the number of columns there are: those a folded group keeps back are in neither.
  const hidden = useMemo(
    () =>
      hiddenColumns(view.columns, arrangement).filter(
        ({ top, summary }) => summary !== false || !folded.has(top?.id ?? ''),
      ).length,
    [view.columns, arrangement, folded],
  )
  // With its heading the mark on it is gone, and the rows would seem to be in no order.
  const sortedBy = hiddenColumns(view.columns, arrangement).find(({ path }) => path === sort?.path)
  const isShared = useSharedRoom(props.card?.isBeside === true, room.width)
  const layout = useMemo(
    () => layoutOf(columns, open, room.width, view.columns, isShared),
    [columns, open, room.width, view.columns, isShared],
  )
  const { rowHeight, canBeDense } = useRowHeight(layout.merged, arrangement.dense)
  const onToggle = useCallback(
    (group: string) => {
      arrange(withGroup(arrangement, group))
    },
    [arrange, arrangement],
  )
  const unsaved = onKeepAgain == null ? null : <UnsavedNote {...{ t, onKeepAgain }} />

  const [store, setStore] = useState(() => createRowStore(source))
  if (store.source !== source) setStore(createRowStore(source, store.seen()))
  const seen = useSyncExternalStore(store.subscribe, store.seen)

  useKeptPlace({ scrollerRef, seen, rowHeight, place, onPlace })
  // What others wrote meanwhile; nothing on screen moves but what they changed (decision 0021, section 3).
  useTabReturn(store.renew)

  const seenAdded = useRef(added)
  useEffect(() => {
    if (seenAdded.current === added) return
    seenAdded.current = added
    store.refresh()
  }, [added, store])

  const seenWritten = useRef(written)
  useEffect(() => {
    if (seenWritten.current === written) return
    seenWritten.current = written
    store.renew()
  }, [written, store])

  const [now, setNow] = useState<GridNow | null>(null)
  const [columnsOpen, setColumnsOpen] = useState<ColumnsOpen>(null)
  const [request, setRequest] = useState<ColumnRequest | null>(null)
  const onJump = useCallback(() => {
    setColumnsOpen('keys')
  }, [])
  const onShow = (path: string): void => {
    const column = view.columns.find((one) => one.path === path)
    if (column === undefined) return
    const isHidden = arrangement.hidden.includes(path)
    const shown = isHidden ? withShown(view.columns, arrangement, [column], true) : arrangement
    const group = column.summary === false ? column.top?.id : undefined
    const next = group !== undefined && folded.has(group) ? withGroup(shown, group) : shown
    if (next !== arrangement) arrange(next)
  }
  const showing = useRef(onShow)
  useLayoutEffect(() => {
    showing.current = onShow
  })
  useEffect(() => {
    if (leadTo === null || !view.columns.some(({ path }) => path === leadTo)) return
    showing.current(leadTo)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the table that has it is only here now
    setRequest({ path: leadTo })
    onLed?.()
  }, [leadTo, view.columns, onLed])
  const stepRef = useRef<((way: Way) => void) | null>(null)
  const onStep = useCallback((way: Way) => {
    stepRef.current?.(way)
  }, [])
  const [isListOpen, setIsListOpen] = useState(false)
  const page = useRowPage({
    ...{ writes, context, view, store, given: newRow?.given ?? NOTHING_GIVEN },
    ...{ isCovered: props.isCovered === true, keeper: props.pageKeeper },
    onShown: (record) => {
      const { newRows, listed, placeOf } = store.seen()
      const [row, scroller] = [placeOf(newName(record)), scrollerRef.current]
      if (row === null || scroller === null) return
      const band = newRows.length === 0 ? null : listed
      scroller.scrollTop = rowTop(row, rowHeight, band) - scroller.clientHeight / 2
    },
    onList: () => {
      setIsListOpen(true)
    },
  })
  const writing = useWriting({
    ...{ writes, context, columns: view.columns, layout, store, now, onShow, onFind },
    ...{ isListOpen, onListOpen: setIsListOpen, onPage: page.open },
    ...{ looseRef: props.looseRef, card: props.card },
    onRequest: setRequest,
    onStep,
  })
  const card = useRowCard({
    ...{ card: props.card, writes, now, seen, layout, rowHeight, scrollerRef },
    onRequest: setRequest,
    onCell: (path, record) => {
      onShow(path)
      setRequest({ path, record })
    },
  })
  const menu = useRowMenu({
    ...{ context, writes, now, scrollerRef, acts: props.rowActs },
    ...{ onHistory: card.onHistory, onCard: card.onCard },
  })
  const onChoose = (path: string): void => {
    const group = columns.find((column) => column.path === path)?.top?.id
    if (group !== undefined && folded.has(group)) onToggle(group)
    setColumnsOpen(null)
    setRequest({ path })
  }
  /** Looks to the side without moving the cell somebody stands on. */
  const onAside = (way: 1 | -1): void => {
    const element = scrollerRef.current
    const from = now?.columns[0]
    if (element === null || from === undefined) return
    const next = layout.columns[columnAside(layout, viewportOf(element), from, way)]
    if (next !== undefined) element.scrollLeft = next.frozen ? 0 : next.left
  }

  const onAddRow = (): void => {
    // What is in an open cell belongs to the row before.
    writeOpen()
    const added = writes?.addRow(store.seen().newRows, newRow?.given ?? {}) ?? null
    if (added === null) return
    const { path, row: record } = added
    onShow(path)
    const sheet = isByFinger() ? ({ isSheet: true } as const) : {}
    setRequest({ path, record, edit: { ...NOTHING_TYPED, mode: 'type', run: path, ...sheet } })
  }
  // Where the columns of the number are one, none of them can be typed into: the row has a page of its own.
  const addRow =
    newRow === null ? null : (
      <button
        type="button"
        className="button-primary"
        disabled={writes === undefined}
        onClick={layout.merged ? page.add : onAddRow}
      >
        {t('grid_new_row', { name: newRow.name })}
      </button>
    )

  return (
    <div className="grid-panel">
      <div className="grid-tools">
        {tools}
        {/* One box: what it leaves is the room of the filters (filters/use-bar-room.ts). */}
        <div className="grid-ends">
          <ColumnsPanel
            {...{ context, arrangement, canBeDense, unsaved, folded, onChoose }}
            columns={view.columns}
            onArrange={arrange}
            open={columnsOpen}
            onOpen={setColumnsOpen}
            onDesign={
              onDesign === undefined
                ? undefined
                : () => {
                    const column =
                      now?.active == null ? undefined : layout.columns[now.active.column]
                    onDesign(column?.parts.at(-1)?.path ?? null)
                  }
            }
          />
          {props.beside}
          {actions === undefined && addRow === null ? null : (
            <div className="grid-actions">
              {actions}
              {addRow}
            </div>
          )}
        </div>
      </div>
      {unsaved}
      {notice == null ? null : (
        // What stands there has no box to type in: the keys are for the table (decision 0029).
        <div
          className="grid-notice"
          onKeyDown={(event) => {
            const way = wayOf(event)
            if (way === null) return
            event.preventDefault()
            if (!event.repeat) onStep(way)
          }}
        >
          {notice}
        </div>
      )}
      <div className="grid-frame">
        <OpenHistory value={card.onHistory}>
          <Grid
            name={labelText(view.label, locale, view.id)}
            {...{ context, layout, room, rowHeight, store, scrollerRef, request, onToggle }}
            columns={view.columns}
            {...{ sort, onSort }}
            onNow={setNow}
            onJump={onJump}
            writes={writes}
            isWriteComing={props.isWriteComing}
            wasInRef={props.wasInRef}
            mark={writes?.marked() ?? null}
            stepRef={stepRef}
            onHint={writing.onHint}
            onEarly={writing.onEarly}
            isPaged={page.isOpen}
            onRowPage={page.open}
            onRowMenu={menu.onRowMenu}
            onCard={card.onCard}
            inCard={card.inCard}
          />
        </OpenHistory>
        <LaterNote {...{ context, layout, room, now }} />
        {writing.list}
        {/* Seen only when it takes long: see grid.css. */}
        {seen.failed === false && now?.isMissing !== false ? (
          <div className="grid-progress" aria-hidden="true" />
        ) : null}
        {seen.failed !== false && now?.isMissing !== false ? (
          <div role="alert" className="grid-message">
            <p>{t(seen.failed === 'busy' ? 'grid_busy' : 'grid_failed')}</p>
            <button
              type="button"
              className="button-secondary"
              onMouseDown={keepFocus}
              onClick={store.retry}
            >
              {t('retry')}
            </button>
          </div>
        ) : null}
        {seen.failed === false && !seen.stale && seen.counted !== null && seen.total === 0 ? (
          onClear === null ? (
            <div className="grid-message">
              <p>{t('grid_no_rows')}</p>
              {about === null ? null : <p className="grid-about">{about}</p>}
              {start}
              {addRow}
            </div>
          ) : (
            <div className="grid-message">
              <p>{t('grid_no_match')}</p>
              <button
                type="button"
                className="button-secondary"
                onClick={() => {
                  // The button goes with the message.
                  scrollerRef.current?.querySelector<HTMLElement>('[role="grid"]')?.focus()
                  onClear()
                }}
              >
                {t('filter_clear')}
              </button>
            </div>
          )
        ) : null}
      </div>
      <StatusRow
        {...{ context, layout, seen, now, hidden, sortedBy, onAside }}
        onRetry={store.retry}
        onRefresh={store.refresh}
        canSort={onSort !== undefined}
        writes={writes}
        acts={
          <>
            <RowHistoryButton {...{ context, writes, now }} onHistory={card.onHistory} />
            {menu.button}
          </>
        }
        writing={writing.status}
      />
      {menu.menu}
      {page.panel}
    </div>
  )
}
