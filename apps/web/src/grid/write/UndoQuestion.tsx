import { useEffect, useState, type ReactElement } from 'react'
import { ConfirmDialog, type ConfirmDialogProps } from '../../ui/ConfirmDialog.tsx'
import { useHold } from '../../ui/hold.ts'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { useWayBack } from './back-to-table.ts'
import type { CellWrites } from './cell-writes.ts'
import { undoText } from './messages-undo.ts'
import { wholeNumberOf } from './undo-text.ts'

export interface UndoQuestionProps {
  readonly writes: CellWrites
  readonly context: CellContext
}

/**
 * Before a press on "Undo" or "Redo" deletes a record (decision 0029, section 3; decision 0023, NK-3 §3): it was opened
 * last, or brought back, or its deletion was undone.
 */
export function UndoQuestion({ writes, context }: UndoQuestionProps): ReactElement | null {
  const { locale } = context
  const { store, view } = writes
  const { question } = writes.seen().undoIn(view.id)
  const id = question?.id
  // The person has gone from the table and come back: no window opens by itself, and nothing is deleted.
  const [before] = useState(id)
  const isLeft = id !== undefined && id === before
  useEffect(() => {
    if (isLeft) store.answer(id, false)
  }, [isLeft, id, store])
  if (question === null || isLeft) return null

  const row = wholeNumberOf(writes, question.record, question.name)
  const { of, was } = question
  const about =
    was !== undefined
      ? row === ''
        ? undoText(locale, `ask_text_${was}_unnamed`)
        : undoText(locale, `ask_text_${was}`, { row })
      : of !== undefined
        ? undoText(locale, 'ask_text_other', { row, type: labelText(of.label, locale, of.type) })
        : row === ''
          ? undoText(locale, 'ask_text_unnamed')
          : undoText(locale, 'ask_text', { row })
  const answer = (isYes: boolean): void => {
    store.answer(question.id, isYes)
  }
  return (
    <Asked
      key={question.id}
      title={row === '' ? undoText(locale, 'ask_unnamed') : undoText(locale, 'ask', { row })}
      confirmLabel={undoText(locale, 'ask_yes')}
      cancelLabel={undoText(locale, 'ask_no')}
      pending={false}
      isDeleting
      onConfirm={() => {
        answer(true)
      }}
      onCancel={() => {
        answer(false)
      }}
    >
      <p>{about}</p>
      {of === undefined && was === undefined ? <p>{undoText(locale, 'ask_cell')}</p> : null}
      {question.canDelete === true ? null : (
        <p>{undoText(locale, question.canDelete === false ? 'ask_final' : 'ask_maybe_final')}</p>
      )}
    </Asked>
  )
}

function Asked(props: ConfirmDialogProps): ReactElement {
  useWayBack()
  return <ConfirmDialog {...props} held={useHold()} />
}
