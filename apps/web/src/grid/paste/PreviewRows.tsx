import {
  memo,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Locale } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import { cellText, cellView, type CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { visible } from '../write/read-cell.ts'
import type { PastedColumn } from './column.ts'
import type { PastedRow } from './headings.ts'
import { readNumberText, type NameOf } from './how-read.ts'
import { inShort } from './PasteMapping.tsx'
import type { PasteMessageKey, Say } from './messages-paste.ts'
import { cellProblemText, rowText } from './problem-text.ts'
import type { PastedCell, ReadRow } from './read-block.ts'
import type { RowState } from './summary.ts'
import { useWindowRows } from './use-window-rows.ts'

/** The same as in grid-paste.css. */
export const ROW_HEIGHT = 34
const ROW_NUMBER_WIDTH = 136
const STATE_WIDTH = 150
const LETTER = 8
const sum = (a: number, b: number): number => a + b
const [NARROWEST, WIDEST] = [96, 240]
/** What the columns that stay leave to the others, at least: with less, the number goes by with them. */
const ROOM_FOR_OTHERS = 320

export interface PreviewColumn {
  readonly pasted: PastedColumn
  readonly column: GridColumn
  /** What stood over it in the worksheet. */
  readonly heading: string
}

export interface PreviewRowsProps {
  readonly say: Say
  readonly context: CellContext
  readonly columns: readonly PreviewColumn[]
  readonly rows: readonly ReadRow[]
  /** By the number of the row. */
  readonly states: ReadonlyMap<number, RowState>
  readonly pasted: ReadonlyMap<number, PastedRow>
  readonly nameOf: NameOf
  /** The row to show, by its number; another `turn` shows the same one again. */
  readonly asked: { readonly row: number; readonly turn: number } | null
}

const TONES: Readonly<Record<RowState, string>> = {
  read: 'tag tag-ok',
  partly: 'tag tag-pending',
  not_new: 'tag tag-error',
  left: 'tag tag-error',
}
const STATES: Readonly<Record<RowState, PasteMessageKey>> = {
  read: 'state_read',
  partly: 'state_partly',
  not_new: 'state_not_new',
  left: 'state_left',
}

/** As the table would show the value, a number as it was read; what the server is to look up stands as it was copied. */
function shown(cell: PastedCell, column: GridColumn, context: CellContext): string {
  if (cell.kind === 'lookup') return visible(cell.text)
  if (cell.kind !== 'value') return ''
  if (typeof cell.value === 'number') {
    const { unit } = column
    const text = readNumberText(cell.value, context.locale, unit)
    return unit === undefined || unit === '%' ? text : `${text} ${unit}`
  }
  const row = { id: '', version: 0, key: '', closed: [], values: { value: cell.value } }
  // As a column of its own: where the value stands in a record is of no matter here.
  const alone = { ...column, path: 'value', top: undefined }
  return cellText(cellView(row, alone, context), context) ?? ''
}

function CellOf({
  say,
  context,
  text,
  cell,
  column: { pasted, column },
  isFromAbove,
}: {
  readonly say: Say
  readonly context: CellContext
  /** As it was copied. */
  readonly text: string
  readonly cell: PastedCell | undefined
  readonly column: PreviewColumn
  readonly isFromAbove: boolean
}): ReactNode {
  if (cell === undefined || cell.kind === 'empty') return null
  if (cell.kind === 'problem') {
    const why = cellProblemText(cell.code, pasted.rule, context.locale)
    return (
      <span className="paste-wrong" title={`${visible(text)}: ${why}`}>
        {inShort(text)}
        <span className="visually-hidden">{`, ${why}`}</span>
      </span>
    )
  }
  const value = shown(cell, column, context)
  // A long one is cut off at the edge of its cell: all of it is seen here.
  if (!isFromAbove) return <span title={value}>{value}</span>
  return (
    <span className="paste-above" title={`${value}, ${say('from_above')}`}>
      {value}
      <span className="visually-hidden">{`, ${say('from_above')}`}</span>
    </span>
  )
}

interface RowProps extends Pick<PreviewRowsProps, 'say' | 'context' | 'columns'> {
  readonly row: ReadRow
  readonly state: RowState
  readonly texts: readonly string[]
  readonly index: number
  readonly lefts: readonly (number | null)[]
  readonly isAsked: boolean
}

const Row = memo(function Row(props: RowProps): ReactElement {
  const { say, context, columns, row, state, texts, index, lefts, isAsked } = props
  const why = ((): string | undefined => {
    if (row.code !== undefined) return rowText(row.code, context.locale)
    return state === 'not_new' ? say('row_not_new') : undefined
  })()
  return (
    <tr
      aria-rowindex={index + 2}
      data-row={row.row}
      data-state={state}
      className={isAsked ? 'paste-asked' : undefined}
    >
      <th scope="row" className="paste-fixed" style={{ left: 0 }}>
        {row.row}
      </th>
      <td title={why}>
        <span className={TONES[state]}>{say(STATES[state])}</span>
        {why === undefined ? null : <span className="visually-hidden">{`, ${why}`}</span>}
      </td>
      {columns.map((one, i) => {
        const { path, at } = one.pasted
        const left = lefts[i] ?? null
        return (
          <td key={path} {...(left === null ? {} : { className: 'paste-fixed', style: { left } })}>
            <CellOf
              {...{ say, context }}
              text={texts[at] ?? ''}
              cell={row.cells[path]}
              column={one}
              isFromAbove={row.fromAbove.includes(path)}
            />
          </td>
        )
      })}
    </tr>
  )
})

/** From the longest of what is in it, so that the columns do not move while the rows are scrolled. */
function widthsOf(
  columns: readonly PreviewColumn[],
  pasted: ReadonlyMap<number, PastedRow>,
  nameOf: NameOf,
  locale: Locale,
): readonly number[] {
  const rows = [...pasted.values()]
  return columns.map(({ pasted: { path, at, rule }, column, heading }) => {
    // "BW" is shown by the name it has in the list
    const names = (rule.options ?? []).map(({ label }) => labelText(label, locale, '').length)
    const longest = rows.reduce(
      (most, { cells }) => Math.max(most, cells[at]?.length ?? 0),
      Math.max(nameOf(path).length, heading.length, (column.unit?.length ?? 0) + 8, ...names),
    )
    return Math.min(WIDEST, Math.max(NARROWEST, longest * LETTER + 24))
  })
}

export function PreviewRows(props: PreviewRowsProps): ReactElement {
  const { say, context, columns, rows, states, pasted, nameOf, asked } = props
  const scrollerRef = useRef<HTMLDivElement>(null)
  const { from, to, width, onScroll } = useWindowRows(scrollerRef, rows.length, ROW_HEIGHT)
  const widths = useMemo(
    () => widthsOf(columns, pasted, nameOf, context.locale),
    [columns, pasted, nameOf, context.locale],
  )
  /** Where the parts of the number stay while the others go by; null: it goes with them. */
  const lefts = useMemo(() => {
    const own = columns.map(({ pasted: { key } }, i) => (key === undefined ? 0 : (widths[i] ?? 0)))
    const hasRoom = width - own.reduce(sum, ROW_NUMBER_WIDTH) >= ROOM_FOR_OTHERS
    return columns.map(({ pasted: { key } }, i) =>
      key === undefined || !hasRoom ? null : own.slice(0, i).reduce(sum, ROW_NUMBER_WIDTH),
    )
  }, [columns, widths, width])

  useEffect(() => {
    const element = scrollerRef.current
    if (asked === null || element === null) return
    const at = rows.findIndex(({ row }) => row === asked.row)
    if (at === -1) return
    element.scrollTop = Math.max(0, (at - 2) * ROW_HEIGHT)
    element.focus()
  }, [asked, rows])

  const all = ROW_NUMBER_WIDTH + STATE_WIDTH + widths.reduce(sum, 0)
  const fixed = (left: number | null): { className?: string; style?: CSSProperties } =>
    left === null ? {} : { className: 'paste-fixed', style: { left } }
  const spacer = (count: number): ReactNode =>
    count === 0 ? null : (
      <tr aria-hidden="true" className="paste-spacer">
        <td colSpan={columns.length + 2} style={{ height: count * ROW_HEIGHT }} />
      </tr>
    )
  return (
    <div
      ref={scrollerRef}
      className="paste-rows"
      tabIndex={0}
      role="region"
      aria-label={say('rows_label')}
      onScroll={onScroll}
    >
      <table aria-rowcount={rows.length + 1} style={{ width: all }}>
        <colgroup>
          <col style={{ width: ROW_NUMBER_WIDTH }} />
          <col style={{ width: STATE_WIDTH }} />
          {columns.map(({ pasted: { path } }, i) => (
            <col key={path} style={{ width: widths[i] }} />
          ))}
        </colgroup>
        <thead>
          <tr aria-rowindex={1}>
            <th scope="col" {...fixed(0)}>
              {say('copied_row')}
            </th>
            <th scope="col">{say('state')}</th>
            {columns.map(({ pasted: { path }, heading }, i) => (
              <th key={path} scope="col" {...fixed(lefts[i] ?? null)}>
                <span title={nameOf(path)}>{nameOf(path)}</span>
                <span className="paste-from" title={heading}>
                  {heading}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {spacer(from)}
          {rows.slice(from, to).map((row, i) => (
            <Row
              key={row.row}
              {...{ say, context, columns, row, lefts }}
              state={states.get(row.row) ?? 'read'}
              texts={pasted.get(row.row)?.cells ?? []}
              index={from + i}
              isAsked={asked?.row === row.row}
            />
          ))}
          {spacer(rows.length - to)}
        </tbody>
      </table>
    </div>
  )
}
