import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { useTabReturn } from '../ui/use-tab-return.ts'
import type { CellContext } from './cell-value.ts'
import { ColumnJump } from './ColumnJump.tsx'
import {
  arrangedColumns,
  AS_DEFINED,
  hiddenColumns,
  withGroup,
  type Arrangement,
} from './columns/arrangement.ts'
import { ColumnsPanel } from './columns/ColumnsPanel.tsx'
import type { SortChoice } from './filters/query.ts'
import { Grid, type ColumnRequest, type GridNow } from './Grid.tsx'
import { columnAside } from './keys.ts'
import { LaterNote } from './LaterNote.tsx'
import { foldedGroups, layoutOf } from './layout.ts'
import { createRowStore } from './row-store.ts'
import { StatusRow } from './StatusRow.tsx'
import type { GridView, RowSource } from './types.ts'
import { useKeptPlace, type GridPlace } from './use-kept-place.ts'
import { useRowHeight } from './use-row-height.ts'
import { useRoom, viewportOf } from './use-viewport.ts'

export interface GridPanelProps {
  readonly t: Translate
  readonly locale: Locale
  readonly view: GridView
  /** The rows of one list; another filter or order is another source. */
  readonly source: RowSource
  /** At the start of the row over the table: search and filters. */
  readonly tools?: ReactNode
  /** At its end: what adds to the table. */
  readonly actions?: ReactNode
  /** Under what is said where it has no rows yet. */
  readonly start?: ReactNode
  /** Another number: rows were added, and what is on screen is read again. */
  readonly added?: number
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
  /** Tries again to keep the last change; null: it was kept. */
  readonly onKeepAgain?: (() => void) | null
}

/** A record table with what stands around it: the way to a column over it, where one is under it. */
export function GridPanel(props: GridPanelProps): ReactElement {
  const { t, locale, view, source, tools, actions, start, added = 0, about = null } = props
  const { sort = null, onSort, onClear = null, place, onPlace, onArrange, onKeepAgain } = props
  const { lists } = view
  const context = useMemo<CellContext>(() => ({ t, locale, lists }), [t, locale, lists])
  const scrollerRef = useRef<HTMLDivElement>(null)
  const room = useRoom(scrollerRef)

  const [arrangement, setArrangement] = useState(props.arrangement ?? AS_DEFINED)
  const arrange = useCallback(
    (next: Arrangement): void => {
      setArrangement(next)
      onArrange?.(next)
    },
    [onArrange],
  )
  const columns = useMemo(
    () => arrangedColumns(view.columns, arrangement),
    [view.columns, arrangement],
  )
  const open = useMemo(() => new Set(arrangement.open), [arrangement.open])
  // Beside the number of columns there are: those a folded group keeps back are in neither.
  const hidden = useMemo(() => {
    const kept = foldedGroups(view.columns, open)
    return hiddenColumns(view.columns, arrangement).filter(
      ({ top, summary }) => summary !== false || !kept.has(top?.id ?? ''),
    ).length
  }, [view.columns, arrangement, open])
  const folded = useMemo(() => foldedGroups(columns, open), [columns, open])
  const layout = useMemo(() => layoutOf(columns, open, room.width), [columns, open, room.width])
  const { rowHeight, canBeDense } = useRowHeight(layout.merged, arrangement.dense)
  const onToggle = useCallback(
    (group: string) => {
      arrange(withGroup(arrangement, group))
    },
    [arrange, arrangement],
  )
  const unsaved =
    onKeepAgain == null ? null : (
      <div role="alert" className="columns-unsaved">
        <p>{t('columns_not_saved')}</p>
        <button type="button" className="button-quiet" onClick={onKeepAgain}>
          {t('retry')}
        </button>
      </div>
    )

  const [store, setStore] = useState(() => createRowStore(source))
  if (store.source !== source) setStore(createRowStore(source, store.seen()))
  const seen = useSyncExternalStore(store.subscribe, store.seen)

  useKeptPlace({ scrollerRef, seen, rowHeight, place, onPlace })
  // What others wrote meanwhile; nothing on screen moves but what they changed (decision 0021, section 3).
  useTabReturn(store.refresh)

  const seenAdded = useRef(added)
  useEffect(() => {
    if (seenAdded.current === added) return
    seenAdded.current = added
    store.refresh()
  }, [added, store])

  const [now, setNow] = useState<GridNow | null>(null)
  const [jumping, setJumping] = useState(false)
  const [request, setRequest] = useState<ColumnRequest | null>(null)
  const onJump = useCallback(() => {
    setJumping(true)
  }, [])
  const onChoose = (path: string): void => {
    const group = columns.find((column) => column.path === path)?.top?.id
    if (group !== undefined && folded.has(group)) onToggle(group)
    setJumping(false)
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

  return (
    <div className="grid-panel">
      <div className="grid-tools">
        {tools}
        <ColumnJump
          {...{ context, columns, folded, onChoose }}
          open={jumping}
          onOpen={setJumping}
        />
        <ColumnsPanel
          {...{ context, arrangement, canBeDense, unsaved }}
          columns={view.columns}
          onArrange={arrange}
        />
        {actions === undefined ? null : <div className="grid-actions">{actions}</div>}
      </div>
      {unsaved}
      <div className="grid-frame">
        <Grid
          name={labelText(view.label, locale, view.id)}
          {...{ context, layout, room, rowHeight, store, scrollerRef, request, onToggle }}
          columns={view.columns}
          {...{ sort, onSort }}
          onNow={setNow}
          onJump={onJump}
        />
        <LaterNote {...{ context, layout, room, now }} />
        {/* Seen only when it takes long: see grid.css. */}
        {seen.failed === false && now?.isMissing !== false ? (
          <div className="grid-progress" aria-hidden="true" />
        ) : null}
        {seen.failed !== false && now?.isMissing !== false ? (
          <div role="alert" className="grid-message">
            <p>{t(seen.failed === 'busy' ? 'grid_busy' : 'grid_failed')}</p>
            <button type="button" className="button-secondary" onClick={store.retry}>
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
        {...{ context, layout, seen, now, hidden, onAside }}
        onRetry={store.retry}
        onRefresh={store.refresh}
        canSort={onSort !== undefined}
      />
    </div>
  )
}
