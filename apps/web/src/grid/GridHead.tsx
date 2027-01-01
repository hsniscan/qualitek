import { memo, type ReactElement, type Ref } from 'react'
import type { MessageKey } from '../messages.ts'
import { ClockIcon, MinusIcon, PlusIcon, SortDownIcon, SortUpIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import type { CellContext } from './cell-value.ts'
import type { SortChoice } from './filters/query.ts'
import { laterText } from './later-text.ts'
import { fitsBand, type Band, type GridLayout, type PlacedColumn } from './layout.ts'

export interface GridHeadProps {
  readonly context: CellContext
  readonly layout: GridLayout
  readonly firstColumn: number
  readonly endColumn: number
  /** The active heading, if one is; it is drawn wherever the table is scrolled to. */
  readonly active: number | null
  readonly cellRef: Ref<HTMLDivElement>
  readonly onToggle: (group: string) => void
  /** The order somebody chose; that of the table itself is no mark on a heading. */
  readonly sort: SortChoice | null
  readonly canSort: boolean
}

/** What the table is put in order by when a heading is pressed; undefined: it is not. */
export function sortedBy({ parts }: PlacedColumn): string | undefined {
  // Frozen columns that became one are called by the last of them.
  const last = parts.at(-1)
  return last?.sort === true ? last.path : undefined
}

/** Whether the group over a column can be folded, and is not. */
export const bandOver = (
  { bands, frozenBands }: GridLayout,
  { parts }: PlacedColumn,
): Band | undefined => {
  const top = parts.length === 1 ? parts[0]?.top?.id : undefined
  return top === undefined ? undefined : [...bands, ...frozenBands].find(({ id }) => id === top)
}

/** The upper headings are for the eye: a screen reader hears them in the name of every column. */
function Bands({
  context: { t, locale },
  bands,
  before,
  onToggle,
}: {
  readonly context: CellContext
  readonly bands: readonly Band[]
  /** Where the name stops when its columns go on under the frozen ones. */
  readonly before: number
  readonly onToggle: (group: string) => void
}): ReactElement[] {
  return bands.map((band) => {
    const { id, label, short, left, width, open } = band
    const name = labelText(label, locale, id)
    const isWhole = fitsBand(name, band)
    const shown = isWhole || short === undefined ? name : labelText(short, locale, name)
    const key: MessageKey = open === true ? 'grid_group_close' : 'grid_group_open'
    return (
      <div
        key={`${id} ${String(left)}`}
        aria-hidden="true"
        className="grid-band"
        style={{ left, width }}
      >
        <span
          className="grid-band-name"
          style={{ left: before }}
          title={isWhole ? undefined : name}
        >
          {shown}
          {open === null ? null : (
            // With the keyboard the heading under it does the same.
            <button
              type="button"
              tabIndex={-1}
              className="grid-band-button"
              title={t(key, { group: name })}
              // The focus stays in the table: nothing in here is there for a screen reader.
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={() => {
                onToggle(id)
              }}
            >
              {open ? <MinusIcon /> : <PlusIcon />}
            </button>
          )}
        </span>
      </div>
    )
  })
}

type HeadShared = Pick<GridHeadProps, 'context' | 'layout' | 'cellRef' | 'sort' | 'canSort'>
interface HeadingProps extends HeadShared {
  readonly column: PlacedColumn
  readonly at: number
  readonly active: boolean
}

const ORDERS = { none: 'none', asc: 'ascending', desc: 'descending' } as const

function Heading(props: HeadingProps): ReactElement {
  const { context, layout, column, at, active, cellRef, sort, canSort } = props
  const { t, locale } = context
  const names = column.parts.map(({ name, path }) => labelText(name, locale, path))
  const labels = column.parts.map(({ label, path }) => labelText(label, locale, path))
  const only = column.parts.length === 1 ? column.parts[0] : undefined
  const band = bandOver(layout, column)
  const noteId = `grid-note-${String(at)}`
  const isLate = only?.later !== undefined
  const path = canSort ? sortedBy(column) : undefined
  const order = path === undefined || sort?.path !== path ? null : sort.desc ? 'desc' : 'asc'
  const keys = [
    ...(path === undefined ? [] : ['Enter']),
    ...(band === undefined || band.open === null ? [] : ['Space']),
  ]
  const look = [
    'grid-heading',
    ...(band === undefined ? ['is-tall'] : []),
    ...(path === undefined ? [] : ['is-sortable']),
    ...(only?.isAdded === true ? ['is-added'] : []),
  ]
  return (
    <div
      ref={active ? cellRef : undefined}
      role="columnheader"
      aria-colindex={at + 1}
      aria-label={names.join(' / ')}
      aria-expanded={band?.open ?? undefined}
      aria-sort={path === undefined ? undefined : ORDERS[order ?? 'none']}
      aria-keyshortcuts={keys.length === 0 ? undefined : keys.join(' ')}
      aria-describedby={isLate ? noteId : undefined}
      tabIndex={active ? 0 : undefined}
      data-column={at}
      className={look.join(' ')}
      style={{ left: column.left, width: column.width }}
    >
      <span className="grid-heading-text">{labels.at(-1)}</span>
      {order === null ? null : (
        <span className="grid-sorted">{order === 'desc' ? <SortDownIcon /> : <SortUpIcon />}</span>
      )}
      {isLate ? (
        <>
          <span
            className="grid-later"
            title={t(only.later === 'uploads' ? 'grid_later_uploads' : 'grid_later')}
          >
            <ClockIcon />
          </span>
          <span id={noteId} className="visually-hidden">
            {t(laterText(only.later))}
          </span>
        </>
      ) : null}
    </div>
  )
}

/** The headings, which stay on top; those of the frozen columns stay at the left as well. */
export const GridHead = memo(function GridHead(props: GridHeadProps): ReactElement {
  const { context, layout, firstColumn, endColumn, active, onToggle } = props
  const { columns, frozenCount, frozenWidth, scrollWidth, bands, frozenBands } = layout
  const heading = (at: number): ReactElement | null => {
    const column = columns[at]
    return column === undefined ? null : (
      <Heading key={column.id} {...props} column={column} at={at} active={at === active} />
    )
  }
  const inSight = Array.from(
    { length: Math.max(0, endColumn - firstColumn) },
    (_, i) => firstColumn + i,
  )
  const apart =
    active !== null && active >= frozenCount && !inSight.includes(active) ? [active] : []
  return (
    <div className="grid-head" role="rowgroup" style={{ width: frozenWidth + scrollWidth }}>
      <div role="row" aria-rowindex={1} data-row={-1}>
        <div className="grid-frozen" role="presentation" style={{ width: frozenWidth }}>
          {columns.slice(0, frozenCount).map((_, at) => heading(at))}
          <Bands {...{ context, onToggle }} bands={frozenBands} before={0} />
        </div>
        <div className="grid-head-rest" role="presentation" style={{ left: frozenWidth }}>
          {[...inSight, ...apart].toSorted((a, b) => a - b).map(heading)}
          <Bands {...{ context, bands, onToggle }} before={frozenWidth} />
          {layout.edges.map((left) => (
            <i key={left} role="presentation" className="grid-line" style={{ left }} />
          ))}
        </div>
      </div>
    </div>
  )
})
