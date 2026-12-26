import type { ReactElement } from 'react'
import { RedoIcon, UndoIcon } from '../../ui/icons.tsx'
import { keepFocus } from '../StatusRow.tsx'
import type { WriteStatusProps } from '../writing.ts'
import { backToTable } from './back-to-table.ts'
import type { CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { undoText } from './messages-undo.ts'
import type { Way } from './steps.ts'
import type { UndoCode } from './undo-codes.ts'
import { noticeText, waitingText } from './undo-text.ts'

// "Undo" and "Redo" in the line under the table, and what became of the last press (decision 0029, sections 2, 4, 8).

/** They are told to look at the table: the button that reads it again stays beside that (grid-write.css). */
const TO_LOOK: ReadonlySet<UndoCode> = new Set([
  'opening_unsure',
  'deletion_unsure',
  'return_unsure',
  'still_there',
  'still_in_bin',
  'change_unsure',
  'change_unsure_more',
])

export interface UndoStatusProps extends Pick<
  WriteStatusProps,
  'context' | 'active' | 'onStep' | 'onGoTo' | 'isMarkAside'
> {
  readonly writes: CellWrites
}

export function UndoStatus(props: UndoStatusProps): ReactElement {
  const { writes, context, active, onStep, onGoTo, isMarkAside } = props
  const { locale } = context
  const seen = writes.seen()
  const { canUndo, canRedo, now, notice } = seen.undoIn(writes.view.id)
  const said =
    notice === null || now !== null
      ? { done: '', failed: '' }
      : noticeText(writes, context, notice, { record: active?.record.id })
  const isToLook = notice?.stayed != null && TO_LOOK.has(notice.stayed.code)
  const mark = writes.marked()
  // Of a row that is not saved they are told what to do in it: from elsewhere they have to go there.
  const isElsewhere = notice?.stayed?.code === 'row_unsaved' && active?.record.id !== notice.record
  const waits = now === null ? '' : waitingText(context, now, seen.isOffline)
  const button = (way: Way, icon: ReactElement): ReactElement => (
    <button
      type="button"
      className="button-quiet undo-button"
      aria-label={undoText(locale, way === 'undo' ? 'undo_keys' : 'redo_keys')}
      title={undoText(locale, way === 'undo' ? 'undo_keys' : 'redo_keys')}
      // The person stays in the table, and what is in an open box is not written by it.
      onMouseDown={keepFocus}
      onClick={({ currentTarget }) => {
        const isInButton = document.activeElement === currentTarget
        onStep(way)
        // It may go from the page with what it did.
        if (isInButton) backToTable()
      }}
    >
      {icon}
      {undoText(locale, way)}
    </button>
  )
  return (
    <>
      <span
        className={isToLook ? 'undo-said is-to-look' : 'undo-said'}
        title={[waits === '' ? said.done : waits, said.failed].join(' ').trim()}
      >
        <span role="status" className="undo-done">
          {waits === '' ? said.done : waits}
        </span>
        {/* Another element for another press: the same words are said again. */}
        {said.failed === '' ? null : (
          <span key={notice?.id} role="alert" className="undo-failed">
            {said.failed}
          </span>
        )}
      </span>
      {mark !== null && onGoTo !== null && (isMarkAside || isElsewhere) && now === null ? (
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            onGoTo(mark)
          }}
        >
          {cellsText(locale, 'go')}
        </button>
      ) : null}
      {canUndo ? button('undo', <UndoIcon />) : null}
      {canRedo ? button('redo', <RedoIcon />) : null}
    </>
  )
}
