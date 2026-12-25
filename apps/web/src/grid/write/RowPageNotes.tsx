import type { ReactElement } from 'react'
import { CheckIcon } from '../../ui/icons.tsx'
import type { CellContext } from '../cell-value.ts'
import type { CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { pageText } from './messages-page.ts'
import { LinkingStatus, MissingStatus } from './MissingStatus.tsx'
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

/** Over the fields of a new row: what the line under the table would say (decision 0024, section 10.7). */
export function RowPageNotes(props: RowPageNotesProps): ReactElement {
  const { writes, context, record, left, onShow } = props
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
  return (
    <div className="row-page-notes">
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
      {writes.missing().map((one) => (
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
