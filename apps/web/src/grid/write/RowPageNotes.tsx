import { useLayoutEffect, useRef, type ReactElement } from 'react'
import { CheckIcon } from '../../ui/icons.tsx'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { isNamed } from './cell-names.ts'
import { columnName, type CellWrites } from './cell-writes.ts'
import { FieldWhy, whyAt } from './FieldWhy.tsx'
import { cellsText } from './messages-cells.ts'
import { pageText } from './messages-page.ts'
import { LinkingStatus, MissingStatus } from './MissingStatus.tsx'
import { whyIdOf } from './RowField.tsx'
import { useNotesRoom } from './use-notes-room.ts'
import { NEW_NOTE_MS, useQuiet } from './use-quiet.ts'
import { WriteNotes } from './WriteNotes.tsx'

/** A row that was left with "Save". */
export interface LeftRow {
  readonly record: string
  /** What stood there as its number. */
  readonly number: string
}

export interface RowPageNotesProps {
  readonly writes: CellWrites
  readonly context: CellContext
  /** Of the page; it is not spoken of here. */
  readonly record: string
  readonly left: readonly LeftRow[]
  readonly columns: readonly GridColumn[]
  /** The id of the field of a column. */
  readonly fieldId: (column: GridColumn) => string
  /** Something was not taken by a box, and this is why. */
  readonly hint: string | null
  /** To the rows that were not saved. */
  readonly onShow: () => void
}

/** Rows of this table, but this one, that will not be saved by themselves; not those that wait for a number asked about. */
export function stuckBeside(writes: CellWrites, record: string): readonly string[] {
  const { stuckRows, newRows, problems } = writes.seen()
  const asked = new Set(
    writes.missing().flatMap(({ waiting }) => waiting.map(({ record: of }) => of)),
  )
  const isOnlyAsked = (one: string): boolean =>
    asked.has(one) &&
    problems.every(
      (problem) => problem.record !== one || problem.trouble?.code === 'link_not_found',
    )
  return newRows
    .filter(({ view, record: one }) => view === writes.view.id && stuckRows.has(one))
    .map(({ record: one }) => one)
    .filter((one) => one !== record && !isOnlyAsked(one))
}

/**
 * Over the buttons at the foot of a new row: what the line under the table would say (decision 0024, section 10.7), and
 * whatever else is told after the page has come. It lies over the fields and moves none of them: a finger is on its way
 * to one. For the same reason its own buttons take no press for a moment after anything in it has changed.
 */
export function RowPageNotes(props: RowPageNotesProps): ReactElement {
  const { writes, context, record, left, columns, fieldId, hint, onShow } = props
  const { locale } = context
  const { store } = writes
  const seen = writes.seen()
  const last = left.findLast((one) => {
    const row = seen.newRows.find((other) => other.record === one.record)
    // One that is in the list by now is not among the new ones any more.
    return row === undefined || row.openedAt !== null
  })
  const stuck = stuckBeside(writes, record).length
  const isWaiting = seen.isOffline && seen.waiting > 0
  const missing = writes.missing()
  const whys = columns.filter(isNamed).flatMap((column) => {
    const line = whyAt(writes, record, column)
    return line === null ? [] : [{ column, line }]
  })
  const { linking } = seen
  const what = [
    ...[seen.halted, seen.unreadable > 0, last !== undefined, isWaiting, stuck > 0, hint],
    ...[linking?.isOpen === false ? linking.id : null, missing.map(({ key }) => key)],
    whys.map(({ column, line }) => [column.path, line.key, line.cell.trouble?.code]),
  ]
  const now = JSON.stringify(what)
  const notes = useRef<HTMLDivElement>(null)
  useNotesRoom(notes, record)
  const { begin, isNow, isOn } = useQuiet()
  useLayoutEffect(() => {
    begin(NEW_NOTE_MS)
  }, [begin, now])
  return (
    <div
      ref={notes}
      role="group"
      className="row-page-notes"
      aria-disabled={isOn || undefined}
      onClickCapture={(event) => {
        if (isNow()) event.stopPropagation()
      }}
    >
      <WriteNotes {...{ locale, store, seen }} />
      <p role="status" className="row-page-saved">
        {last === undefined ? null : (
          <>
            <CheckIcon />
            {last.number === ''
              ? pageText(locale, 'saved_unnamed')
              : pageText(locale, 'saved', { number: last.number })}
          </>
        )}
      </p>
      {isWaiting ? (
        <p className="row-page-note write-waits">
          {cellsText(locale, 'offline', { n: seen.waiting })}
        </p>
      ) : null}
      {stuck === 0 ? null : (
        <p className="row-page-note">
          <span role="alert" className="row-page-wrong">
            {pageText(locale, 'not_saved', { n: stuck })}
          </span>
          <button type="button" className="button-quiet" onClick={onShow}>
            {pageText(locale, 'show')}
          </button>
        </p>
      )}
      <p role="alert" className="row-page-wrong">
        {hint}
      </p>
      {whys.map(({ column, line }) => (
        <div key={column.path} id={whyIdOf(fieldId(column))} className="row-page-note">
          <FieldWhy {...{ writes, context, column, line }} name={columnName(column, context)} />
        </div>
      ))}
      {missing.map((one) => (
        <div key={one.key} className="row-page-note">
          <MissingStatus
            {...{ writes, context, onList: onShow, isListOpen: false }}
            missing={[one]}
            wayTo={() => null}
          />
        </div>
      ))}
      <div className="row-page-note is-linked">
        <LinkingStatus {...{ writes, context }} onList={onShow} />
      </div>
    </div>
  )
}
