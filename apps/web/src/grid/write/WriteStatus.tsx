import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { CellContext } from '../cell-value.ts'
import type { Hint, WriteStatusProps } from '../writing.ts'
import { cellWrites, columnName, spotOf, type CellWrites } from './cell-writes.ts'
import { backToTable } from './back-to-table.ts'
import { cellsText } from './messages-cells.ts'
import { LinkingStatus, MissingStatus } from './MissingStatus.tsx'
import { headingOf, notSaved, reasonOf, unsavedOf } from './problem-lines.ts'
import { undoText } from './messages-undo.ts'
import { refusalText } from './refusal-text.ts'
import type { UndoCode } from './undo-codes.ts'
import { UndoQuestion } from './UndoQuestion.tsx'
import { UndoStatus } from './UndoStatus.tsx'
import { isOnPage } from './view-id.ts'

// The part of the line under the table that is about writing (decision 0024, section 4).

/** Shorter than this is not worth a word. */
const LONG_MS = 400

/** Whether something has been so for a while. */
function useLasting(is: boolean): boolean {
  const [isLong, setIsLong] = useState(false)
  useEffect(() => {
    if (!is) return undefined
    const timer = window.setTimeout(() => {
      setIsLong(true)
    }, LONG_MS)
    return () => {
      window.clearTimeout(timer)
      setIsLong(false)
    }
  }, [is])
  return is && isLong
}

export function hintText(hint: Hint, { t, locale }: CellContext): string {
  switch (hint) {
    case 'later':
      return t('grid_later_text')
    case 'uploads':
      return t('grid_later_uploads_text')
    case 'not_yet':
    case 'in_record':
    case 'apart':
    case 'one_cell':
      return cellsText(locale, hint)
    case 'box_open':
      return undoText(locale, hint)
    case 'locked':
    case 'required': {
      const code = hint === 'locked' ? 'field_read_only' : 'required'
      return refusalText(code, { locale, rule: { type: 'text', required: true } }).text
    }
  }
}

/** Some reasons begin with the name of the column themselves: it is said once. */
const notSavedText = (locale: CellContext['locale'], column: string, reason: string): string =>
  column === '' || reason.startsWith(`${column}:`)
    ? cellsText(locale, 'said_not_saved_only', { reason })
    : cellsText(locale, 'said_not_saved', { column, reason })

/** After these the rows on screen say more than is true. */
const OUTDATED: ReadonlySet<string> = new Set([
  'field_read_only',
  'unknown_field',
  'slot_out_of_range',
  'forbidden',
  'record_gone',
  'lookup_closed',
])

/** After these of an undoing nobody knows what stands there, or the row is not what it was. */
const UNSEEN: ReadonlySet<UndoCode> = new Set([
  'undo_unknown',
  'record_deleted',
  'not_found',
  'forbidden',
  'already_reverted',
  'deletion_unsure',
  'return_unsure',
  'change_unsure',
  'change_unsure_more',
])

/** Said once, when it comes up: what somebody has just typed was not saved. */
function useNewProblem(
  writes: CellWrites,
  context: CellContext,
  onOutdated: () => void,
): { readonly text: string; readonly which: string } {
  // A number that is asked about says so itself.
  const { lines } = unsavedOf(writes)
  const keys = lines.map(({ key }) => key).join('\n')
  // What was there already when the table was opened is no news.
  const [told, setTold] = useState({ keys, text: '', isOutdated: false, which: '' })
  if (told.keys !== keys) {
    const before = new Set(told.keys.split('\n'))
    const fresh = lines.filter(({ key }) => !before.has(key)).at(-1)
    if (fresh === undefined) setTold({ ...told, keys, isOutdated: false })
    else {
      const column = headingOf(fresh, context)
      const { text: reason } = reasonOf(fresh.by, context, fresh)
      setTold({
        ...{ keys, which: fresh.key },
        text: notSavedText(context.locale, column, reason),
        isOutdated: OUTDATED.has(fresh.cell.trouble?.code ?? ''),
      })
    }
  }
  useEffect(() => {
    if (told.isOutdated) onOutdated()
  }, [told, onOutdated])
  return { text: lines.length === 0 ? '' : told.text, which: told.which }
}

function newsText(writes: CellWrites, context: CellContext, record: string): string | null {
  const news = writes.newsOf(record)
  if (news.length === 0) return null
  const { locale } = context
  const changes = news.map(({ column, value, isClosed }) =>
    cellsText(locale, isClosed ? 'news_closed' : 'news_one', {
      column: columnName(column, context),
      value: value ?? cellsText(locale, 'empty'),
    }),
  )
  return cellsText(locale, 'news', { changes: changes.join(context.t('list_separator')) })
}

/** What others have changed under the hands of this person; until they say that they have seen it. */
function NewsNote({ writes, context }: { writes: CellWrites; context: CellContext }): ReactElement {
  const records = [...writes.seen().meanwhile.keys()]
  const said = records.flatMap((record) => {
    const text = newsText(writes, context, record)
    return text === null ? [] : [{ record, text }]
  })
  const last = said.at(-1)
  return (
    <>
      <span role="status">{last?.text}</span>
      {last === undefined ? null : (
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            for (const { record } of said) writes.store.dismiss(record)
            backToTable()
          }}
        >
          {cellsText(context.locale, 'ok')}
        </button>
      )}
    </>
  )
}

/** Of a cell that waits for another one of its row to be put right: which. */
function heldText(
  writes: CellWrites,
  { locale }: CellContext,
  { record, column }: NonNullable<WriteStatusProps['active']>,
): string | null {
  const spot = spotOf(column)
  const cell = spot === null ? undefined : writes.seen().cellAt(record.id, spot)
  return cell?.isHeldUp === true
    ? cellsText(locale, 'waits_for', { ground: writes.groundOf(column) })
    : null
}

export function WriteStatus(props: WriteStatusProps): ReactElement {
  const { context, hint, active, isListOpen, onList, wayTo } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const seen = writes.seen()
  const { waiting, isOffline, savedAt, halted } = seen
  const isWaiting = isOffline && waiting > 0
  const isSaving = useLasting(waiting > 0 && !isOffline && halted === null)
  const { missing, lines } = unsavedOf(writes)
  const problems = notSaved(writes, locale)
  const row = active?.record
  const isUnsaved =
    row?.isNew === 'draft' && seen.newRows.some((one) => one.record === row.id && !one.isSent)
  const newProblem = useNewProblem(writes, context, props.onOutdated)
  const offline = cellsText(locale, 'offline', { n: waiting })

  const warning = active === null ? null : writes.warningAt(active.record, active.column)
  const { notice, now } = seen.undoIn(writes.view.id)
  const isUndoSaid = notice !== null || now !== null
  const told = seen.told !== null && isOnPage(seen.told.view, writes.view.id) ? seen.told : null
  const { onOutdated } = props
  const isUnknown = notice?.stayed != null && UNSEEN.has(notice.stayed.code)
  const noticeId = notice?.id
  useEffect(() => {
    if (isUnknown) onOutdated()
  }, [isUnknown, noticeId, onOutdated])
  // What only came along goes without a word when its column is gone: the table is read again all the same.
  const { outdated } = seen
  const wasOutdated = useRef(outdated)
  useEffect(() => {
    if (wasOutdated.current === outdated) return
    wasOutdated.current = outdated
    onOutdated()
  }, [outdated, onOutdated])
  const waitsFor = active === null ? null : heldText(writes, context, active)
  const isGone = active !== null && seen.closed.has(active.record.id)
  // Said already, of what has deleted it; not when they type into it all the same.
  const isDeleted =
    active !== null &&
    seen.deleted.has(active.record.id) &&
    (notice?.record !== active.record.id || hint !== null)
  const about =
    isGone || isDeleted
      ? cellsText(locale, isGone ? 'gone' : 'deleted')
      : hint !== null
        ? hintText(hint, context)
        : warning === null
          ? (waitsFor ?? '')
          : cellsText(locale, warning)
  const time =
    savedAt === null
      ? null
      : new Date(savedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="write-status">
      <span role="status" className="write-hint">
        {about}
      </span>
      <span className="write-news">
        <NewsNote writes={writes} context={context} />
      </span>
      <UndoStatus {...props} writes={writes} />
      {props.isInCard === true ? null : <UndoQuestion {...{ writes, context }} />}
      <span role="status" className="write-asked">
        {told === null ? null : (
          <span key={told.id}>{cellsText(locale, `asked_${told.code}`)}</span>
        )}
      </span>
      {isSaving ? <span>{cellsText(locale, 'saving', { n: waiting })}</span> : null}
      {time !== null && !isSaving && !isWaiting && !isUndoSaid && told === null ? (
        <span className="write-saved">{cellsText(locale, 'saved', { time })}</span>
      ) : null}
      {isWaiting ? (
        <span className="write-waits" aria-hidden="true">
          {offline}
        </span>
      ) : null}
      {/* Said once, not again with every cell that joins the others. */}
      <span role="status" className="visually-hidden">
        {isWaiting ? cellsText(locale, 'offline', { n: 1 }) : ''}
      </span>
      <LinkingStatus {...{ writes, context, onList }} />
      {missing.length === 0 ? null : (
        <MissingStatus {...{ writes, context, missing, isListOpen, onList, wayTo }} />
      )}
      {/* What waits only for a number that is asked about is said with that. */}
      {seen.heldUp === 0 || (missing.length > 0 && lines.length === 0) ? null : (
        <span className="write-waits">{cellsText(locale, 'held_up', { n: seen.heldUp })}</span>
      )}
      {isUnsaved ? (
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            writes.discard(row.id)
            backToTable()
          }}
        >
          {cellsText(locale, 'discard_row')}
        </button>
      ) : null}
      {problems === '' ? null : (
        <button
          type="button"
          className="write-problems"
          aria-expanded={isListOpen}
          onClick={() => {
            onList(!isListOpen)
          }}
        >
          {problems}
        </button>
      )}
      {newProblem.text === '' ? null : (
        // Another element for another cell: the same words are said again.
        <span key={newProblem.which} role="alert" className="visually-hidden">
          {newProblem.text}
        </span>
      )}
    </div>
  )
}
