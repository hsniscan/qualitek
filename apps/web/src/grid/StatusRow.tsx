import type { MouseEvent, ReactElement, ReactNode } from 'react'
import type { Locale, MessageKey } from '../messages.ts'
import { ChevronLeftIcon, ChevronRightIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { cellText, cellView, type CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import { bandOver, sortedBy } from './GridHead.tsx'
import { HEADING } from './keys.ts'
import type { GridLayout, PlacedColumn } from './layout.ts'
import { doubtText } from './marks/marks.ts'
import type { RowsSeen } from './row-store.ts'
import { isTyped, typingText } from './typing.ts'
import type { GridColumn } from './types.ts'
import type { GridWrites } from './writing.ts'

export interface StatusRowProps {
  readonly context: CellContext
  readonly layout: GridLayout
  readonly seen: RowsSeen
  readonly now: GridNow | null
  /** How many columns there would be more, had this person hidden none. */
  readonly hidden: number
  /** What the rows are sorted by, when that is one of them. */
  readonly sortedBy?: GridColumn | undefined
  /** One screen to the side: what Alt and Page Up or Page Down do. */
  readonly onAside: (way: 1 | -1) => void
  readonly onRetry: () => void
  /** Reads what is on screen again. */
  readonly onRefresh: () => void
  readonly canSort: boolean
  readonly writes?: GridWrites | undefined
  /** What can be done with the row they stand on. */
  readonly acts?: ReactNode
  /** What there is to say of what was written. */
  readonly writing?: ReactNode
}

/** Rows are asked for again, and what is typed goes on waiting for them: the person stays in the table. */
export const keepFocus = (event: MouseEvent): void => {
  event.preventDefault()
}

/** With those that were opened under the list since it was read. */
function countText({ t, locale }: CellContext, { inList, newRows }: RowsSeen): string {
  const { counted, total, stale } = inList
  const saved = newRows.filter(({ isNew }) => isNew === 'saved').length
  if (stale || counted === null) return t('grid_counting')
  if (counted === false) return t('grid_count_failed')
  const n = (total + saved).toLocaleString(locale)
  if (saved === 0) return t('grid_count', { n })
  return t('grid_count_new', { n, new: saved.toLocaleString(locale) })
}

function failureKey({ failed, old }: RowsSeen): MessageKey {
  if (failed === 'busy') return 'grid_busy'
  return old ? 'grid_not_renewed' : 'grid_failed_further'
}

/** The clock on the wall of whoever reads it. */
const timeText = (at: number, locale: Locale): string =>
  new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })

const nameOf = ({ name, path }: GridColumn, { locale }: CellContext): string =>
  labelText(name, locale, path)

function valueText(part: GridColumn, { context, now, writes }: StatusRowProps): string {
  const record = now?.active?.record
  const edit = now?.active?.edit ?? null
  const isWaiting = record === undefined || writes === undefined
  if (isWaiting && edit !== null && isTyped(edit)) return typingText(edit)
  if (record === undefined) return context.t('grid_loading_row')
  const over = writes?.over(record) ?? null
  const typed = over?.cells.get(part.path)?.text
  if (typed !== undefined && typed !== '') return typed
  const row = over?.row ?? record
  const text = cellText(cellView(row, part, context), context) ?? context.t('grid_empty')
  const doubt = doubtText(row, part.path, context)
  const said = [doubt, over?.waits?.get(part.path)].filter((one) => typeof one === 'string')
  return [text, ...said.map((one) => `(${one})`)].join(' ')
}

/** What the cell somebody stands on says in full: the column is often far from its heading. */
function activeText(props: StatusRowProps, column: PlacedColumn): readonly string[] {
  const { context, layout, now, canSort } = props
  const { t } = context
  if (now === null) return []
  if (now.active?.row !== HEADING) {
    return column.parts.map((part) =>
      t('grid_cell_now', { column: nameOf(part, context), value: valueText(part, props) }),
    )
  }
  const open = bandOver(layout, column)?.open ?? null
  const names = column.parts.map((part) => nameOf(part, context)).join(' / ')
  const hints = [
    ...(canSort && sortedBy(column) !== undefined ? [t('grid_sort_hint')] : []),
    ...(open === null ? [] : [t(open ? 'grid_group_hint_close' : 'grid_group_hint_open')]),
  ]
  if (hints.length === 0) return [names]
  return [t('grid_heading_now', { column: names, hint: hints.join(t('list_separator')) })]
}

/** Under the table: how many there are, where one stands, and which columns are in sight. */
export function StatusRow(props: StatusRowProps): ReactElement {
  const { context, layout, seen, now, hidden, sortedBy: by } = props
  const { onAside, onRetry, onRefresh } = props
  const { t } = context
  const { columns, frozenCount } = layout
  const [from, end] = now?.columns ?? [frozenCount, frozenCount]
  const column = now?.active == null ? undefined : columns[now.active.column]
  const active =
    column === undefined ? undefined : activeText(props, column).join(t('list_separator'))
  const step = (way: 1 | -1, isOver: boolean): ReactElement => (
    <button
      type="button"
      className="grid-step"
      aria-label={t(way === 1 ? 'grid_columns_after' : 'grid_columns_before')}
      title={t(way === 1 ? 'grid_columns_after' : 'grid_columns_before')}
      aria-disabled={isOver}
      onClick={() => {
        if (!isOver) onAside(way)
      }}
    >
      {way === 1 ? <ChevronRightIcon /> : <ChevronLeftIcon />}
    </button>
  )
  return (
    <div className="grid-status">
      <p role="status" className="grid-count">
        {countText(context, seen)}
      </p>
      {seen.readAt === null ? null : (
        <div className={seen.isMoved ? 'grid-read is-moved' : 'grid-read'}>
          <span role="status">{seen.isMoved ? t('grid_moved') : null}</span>
          {seen.isMoved ? null : (
            <span>{t('grid_read_at', { time: timeText(seen.readAt, context.locale) })}</span>
          )}
          <button type="button" className="button-quiet" onClick={onRefresh}>
            {t('grid_refresh')}
          </button>
        </div>
      )}
      {/* Nothing is missing on screen yet: that it will be is no reason to cover the rows. */}
      {seen.failed !== false && now?.isMissing === false ? (
        <div className="grid-further" role="alert">
          {t(failureKey(seen))}
          <button type="button" className="button-quiet" onMouseDown={keepFocus} onClick={onRetry}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      <div className="grid-now">
        {/* The cell itself is read out; this line is for the eye. */}
        <p className="grid-active" aria-hidden="true" title={active}>
          {active}
        </p>
        <div className="grid-acts">{props.acts}</div>
      </div>
      {props.writing}
      <div className="grid-aside">
        {by === undefined ? null : (
          <span className="grid-hidden">
            {t('columns_hidden_sort', { column: nameOf(by, context) })}
          </span>
        )}
        {hidden === 0 ? null : (
          <span className="grid-hidden">{t('columns_hidden', { n: hidden })}</span>
        )}
        {/* Only what stands at the left is left: there is no range to say and nowhere to step. */}
        {columns.length === frozenCount ? null : (
          <>
            {step(-1, from <= frozenCount)}
            <span>
              {t('grid_columns_in_sight', { first: from + 1, last: end, n: columns.length })}
            </span>
            {step(1, end >= columns.length)}
          </>
        )}
      </div>
    </div>
  )
}
