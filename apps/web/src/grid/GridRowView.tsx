import { memo, type CSSProperties, type ReactElement, type Ref } from 'react'
import { CardButton } from './CardButton.tsx'
import { cellUse } from './cell-use.ts'
import { cellText, cellView, type CellContext } from './cell-value.ts'
import { CheckIcon } from '../ui/icons.tsx'
import { CellContent } from './CellContent.tsx'
import type { GridLayout, PlacedColumn } from './layout.ts'
import { Mark } from './marks/Mark.tsx'
import { doubtText } from './marks/marks.ts'
import { isStanding } from './row-acts.ts'
import type { OpenCard } from './row-card.ts'
import type { GridColumn, GridRow } from './types.ts'
import type { Editing } from './use-editing.ts'
import { TIP_ID, type CellOver, type GridWrites, type RowOver } from './writing.ts'

export interface GridRowViewProps {
  readonly context: CellContext
  readonly layout: GridLayout
  /** Undefined: not read yet. */
  readonly record: GridRow | undefined
  /** Its place in the list, from 0. */
  readonly row: number
  /** Where it is drawn, in pixels. */
  readonly top: number
  readonly firstColumn: number
  readonly endColumn: number
  /** The column of the active cell, which is drawn wherever the table is scrolled to; or none. */
  readonly active: number | null
  readonly cellRef?: Ref<HTMLDivElement> | undefined
  readonly writes: GridWrites | undefined
  readonly marksLocked: boolean
  /** What this person has typed into it; null: nothing that is not in the row. */
  readonly over: RowOver | null
  /** Of the row with an open cell. */
  readonly editing: Editing | null
  /** Typed into the active cell, which cannot be opened yet. */
  readonly waits: string | null
  /** As in GridProps. */
  readonly onCard: OpenCard | null
  /** Its card is open beside the table. */
  readonly isInCard: boolean
}

/** Behind a number that no record has and that can be opened. */
const ASKS = '?'

const boxOf = ({ left, width }: PlacedColumn, before: number): CSSProperties => ({
  left: left + before,
  width,
})

interface CellProps extends Pick<GridRowViewProps, 'writes' | 'marksLocked' | 'editing' | 'waits'> {
  readonly context: CellContext
  /** With what waits to be saved. */
  readonly record: GridRow
  /** As it was read. */
  readonly read: GridRow
  readonly cover: CellOver | undefined
  readonly column: PlacedColumn
  readonly at: number
  readonly before: number
  readonly active: boolean
  readonly cellRef: Ref<HTMLDivElement> | undefined
  /** The last of the frozen columns: with those before it, it says which record this is. */
  readonly isNumber: boolean
  /** Said of the whole row, beside its number. */
  readonly sign: string | null
  /** Of a cell that stands for several columns: what was typed into each. */
  readonly over: RowOver | null
  /** Beside the number of the row; null: no card is opened from here. */
  readonly onCard: (() => void) | null
  readonly isActiveRow: boolean
}

/** The number a record was found by when that is no longer its own: the parts that are others now. */
function oldKeyText(key: string, old: NonNullable<GridRow['oldKey']>, t: CellContext['t']): string {
  const now = key.split(' / ')
  const parts = old.map((part) => (typeof part === 'string' ? part : t('grid_old_key_other')))
  const others = parts.filter((part) => !now.includes(part))
  return t('grid_old_key', { key: (others.length === 0 ? parts : others).join(' / ') })
}

function Cell(props: CellProps): ReactElement {
  const { context, record, read, cover, column, at, before, active, cellRef, isNumber } = props
  const { writes, marksLocked, editing, waits, sign } = props
  const { t } = context
  const parts = column.parts.map((part) => cellView(record, part, context))
  const isOpen = active && editing !== null
  // The one that is open, also where the table has become narrow around it.
  const only =
    (isOpen ? editing.part : null) ?? (column.parts.length === 1 ? column.parts[0] : undefined)
  const isEmpty = cover?.text === undefined && parts.every(({ kind }) => kind === 'empty')
  const isClosed = parts.every(({ kind }) => kind === 'closed')
  const { oldKey } = record
  const use = marksLocked ? cellUse(record, column) : null
  const isLocked = use === 'locked' || use === 'later' || use === 'uploads'
  const isAsking = cover?.look === 'asks'
  const isRefused = cover?.look === 'refused'
  const waiting = only === undefined ? undefined : props.over?.waits?.get(only.path)
  const hasTip = isRefused || isAsking || waiting !== undefined
  const own = writes === undefined || only === undefined ? null : { writes, context, column: only }
  const said = isNumber ? sign : null
  const isOld = isNumber && oldKey !== undefined && said === null
  const was = isOld ? oldKeyText(record.key, oldKey, t) : null
  const view = only === undefined || cover?.text !== undefined ? undefined : parts[0]
  const isMisfit = view?.kind === 'value' && view.misfit !== undefined
  const doubt =
    record.doubts === undefined || only === undefined || view?.kind !== 'value'
      ? null
      : doubtText(record, only.path, context)
  const look = [
    'grid-cell',
    ...(isClosed ? ['is-closed'] : []),
    ...(was === null || only === undefined ? [] : ['has-old-key']),
    ...(said === null || only === undefined ? [] : ['has-sign']),
    ...(isLocked ? ['is-locked'] : []),
    ...(isMisfit ? ['is-misfit'] : []),
    ...(doubt === null ? [] : ['is-doubtful']),
    ...(only?.isAdded === true ? ['is-added'] : []),
    ...(cover === undefined ? [] : [`is-${cover.look}`]),
    ...(isOpen ? ['is-open'] : []),
  ]
  return (
    <div
      ref={active ? cellRef : undefined}
      role="gridcell"
      aria-colindex={at + 1}
      // Of the cell somebody stands on; the others are read by their text, and most are empty.
      aria-label={active && isEmpty ? t('grid_empty') : undefined}
      aria-readonly={use === null || use === 'open' ? undefined : true}
      aria-invalid={isRefused || undefined}
      aria-describedby={active && hasTip ? TIP_ID : undefined}
      tabIndex={active ? 0 : undefined}
      data-column={at}
      className={look.join(' ')}
      style={boxOf(column, before)}
    >
      {own !== null && isOpen && editing.start !== null ? (
        <own.writes.CellEditor
          {...own}
          key={own.column.path}
          record={read}
          start={editing.start}
          onEnd={editing.end}
          onHint={editing.hint}
        />
      ) : active && waits !== null ? (
        waits
      ) : only === undefined ? (
        <MergedKey {...{ context, record, column, was }} sign={said} over={props.over} />
      ) : (
        <>
          {isNumber && record.isNew === 'saved' && cover?.text === undefined ? (
            <Saved t={t} />
          ) : null}
          {cover?.isMissing === true
            ? t('grid_required')
            : (cover?.text ?? (
                <Marked kind="asked" text={waiting ?? null}>
                  <Marked kind="doubt" text={doubt}>
                    <CellContent t={t} view={view ?? { kind: 'empty' }} />
                  </Marked>
                </Marked>
              ))}
          {/* Colour is not the only sign. */}
          {isAsking ? <span className="grid-asks">{ASKS}</span> : null}
          <Sign text={said} />
        </>
      )}
      {own !== null && active && hasTip ? (
        <own.writes.CellTip
          {...{ ...own, isOpen }}
          record={read}
          isSheet={editing?.start?.isSheet === true}
        />
      ) : null}
      {was === null || only === undefined || isOpen ? null : (
        <>
          {' '}
          <span className="grid-old-key" title={was}>
            {was}
          </span>
        </>
      )}
      {props.onCard === null || isOpen ? null : (
        <CardButton t={t} onOpen={props.onCard} isShown={props.isActiveRow} />
      )}
    </div>
  )
}

function Marked({
  kind,
  text,
  children,
}: {
  readonly kind: 'doubt' | 'asked'
  readonly text: string | null
  readonly children: ReactElement
}): ReactElement {
  if (text === null) return children
  return (
    <Mark kind={kind} title={text} said={` (${text})`}>
      {children}
    </Mark>
  )
}

function Saved({ t }: Pick<CellContext, 't'>): ReactElement {
  return (
    <span className="grid-saved">
      <CheckIcon />
      <span className="visually-hidden">{t('grid_saved_row')} </span>
    </span>
  )
}

function Sign({ text }: { readonly text: string | null }): ReactElement | null {
  if (text === null) return null
  return (
    <>
      {' '}
      <span className="grid-sign">{text}</span>
    </>
  )
}

/** Every frozen column in one, on a narrow screen: the last says which record it is, the others where. */
function MergedKey({
  context,
  record,
  column,
  was,
  sign,
  over,
}: Pick<CellProps, 'context' | 'record' | 'column' | 'sign' | 'over'> & {
  readonly was: string | null
}): ReactElement {
  const texts = column.parts.map((part) => {
    const typed = coverOf(over, part)
    if (typed?.isMissing === true) return context.t('grid_required')
    return typed?.text ?? cellText(cellView(record, part, context), context)
  })
  const before = texts.slice(0, -1).filter((text) => text !== null)
  // Some are called by the whole of their number, which begins with the one they stand on: "ISO-1", "ISO-1 / SP-2".
  const under = before.filter((text, at) => before[at + 1]?.startsWith(`${text} / `) !== true)
  const isAsking = column.parts.some((part) => coverOf(over, part)?.look === 'asks')
  // What a new row waits for is longer than the room beside its number, and is read before where it stands.
  const isWaiting = record.isNew === 'draft'
  return (
    <>
      <span className="grid-key">
        {record.isNew === 'saved' ? <Saved t={context.t} /> : null}
        {texts.at(-1)}
        {isAsking ? <span className="grid-asks">{ASKS}</span> : null}
        <Sign text={isWaiting ? null : sign} />
      </span>{' '}
      <span className="grid-key-detail">
        {isWaiting && sign !== null ? (
          <>
            <span className="grid-sign">{sign}</span>
            {under.length === 0 ? null : ' · '}
          </>
        ) : null}
        {[under.join(' / '), ...(was === null ? [] : [was])].join(' · ')}
      </span>
    </>
  )
}

const coverOf = (over: RowOver | null, column: GridColumn | undefined): CellOver | undefined =>
  over?.cells.get(column?.path ?? '')

/** Where several columns are one: what is wrong with any of them is told of that. */
function mergedCover(over: RowOver | null, parts: readonly GridColumn[]): CellOver | undefined {
  const all = parts.flatMap((part) => coverOf(over, part) ?? [])
  const found =
    all.find(({ look }) => look === 'refused') ??
    all.find(({ look }) => look === 'asks') ??
    all.find(({ look }) => look === 'saving' || look === 'waiting')
  return found === undefined ? undefined : { look: found.look }
}

/** A row that is still on its way is one thing on the screen, not ninety. */
function Waiting({ context, layout, active, cellRef }: GridRowViewProps): ReactElement {
  return (
    <div className="grid-frozen" role="presentation" style={{ width: layout.frozenWidth }}>
      <div
        ref={active === null ? undefined : cellRef}
        role="gridcell"
        aria-colindex={1}
        tabIndex={active === null ? undefined : 0}
        className="grid-waiting"
      >
        <span className="visually-hidden">{context.t('grid_loading_row')}</span>
      </div>
    </div>
  )
}

export const GridRowView = memo(function GridRowView(props: GridRowViewProps): ReactElement {
  const { context, layout, record: read, row, top, active, cellRef, over } = props
  const { writes, marksLocked, editing, waits, onCard } = props
  const record = over?.row ?? read
  const hasCard = onCard !== null && read !== undefined && isStanding(read, writes)
  const { columns, frozenCount, frozenWidth, scrollWidth } = layout
  const cell = (at: number, before: number): ReactElement | null => {
    const column = columns[at]
    if (read === undefined || record === undefined || column === undefined) return null
    const isNumber = at === Math.max(0, frozenCount - 1)
    const [only, ...others] = column.parts
    const cover = others.length === 0 ? coverOf(over, only) : mergedCover(over, column.parts)
    const own = {
      ...{ context, record, column, at, before, active: at === active, cellRef, isNumber },
      sign: over?.sign ?? null,
      onCard:
        hasCard && isNumber
          ? () => {
              onCard(read, true)
            }
          : null,
      isActiveRow: active !== null,
    }
    const written = { read, cover, over, writes, marksLocked, editing, waits }
    return <Cell key={column.id} {...own} {...written} />
  }
  const drawn = Array.from(
    { length: Math.max(0, props.endColumn - props.firstColumn) },
    (_, i) => props.firstColumn + i,
  )
  const apart = active !== null && active >= frozenCount && !drawn.includes(active) ? [active] : []
  return (
    <div
      role="row"
      // The headings are the first row.
      aria-rowindex={row + 2}
      data-row={row}
      className={[
        'grid-row',
        ...(over?.isGone === true ? [over.sign === null ? 'is-gone' : 'is-deleted'] : []),
        ...(record?.isNew === undefined ? [] : ['is-new']),
        ...(props.isInCard ? ['is-in-card'] : []),
        ...(record === undefined ? ['is-coming'] : []),
      ].join(' ')}
      style={{ top, width: frozenWidth + scrollWidth }}
    >
      {record === undefined ? (
        <Waiting {...props} />
      ) : (
        <>
          <div className="grid-frozen" role="presentation" style={{ width: frozenWidth }}>
            {columns.slice(0, frozenCount).map((_, at) => cell(at, 0))}
          </div>
          {[...drawn, ...apart].toSorted((a, b) => a - b).map((at) => cell(at, frozenWidth))}
        </>
      )}
    </div>
  )
})
