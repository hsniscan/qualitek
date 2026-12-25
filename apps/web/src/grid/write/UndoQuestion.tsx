import { useEffect, useState, type ReactElement } from 'react'
import { ConfirmDialog } from '../../ui/ConfirmDialog.tsx'
import type { CellContext } from '../cell-value.ts'
import { backToTable } from './back-to-table.ts'
import type { CellWrites } from './cell-writes.ts'
import { undoText } from './messages-undo.ts'
import { numberOf } from './undo-text.ts'

export interface UndoQuestionProps {
  readonly writes: CellWrites
  readonly context: CellContext
}

/** Before the record that was opened last is deleted (decision 0029, section 3). */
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

  const row = numberOf(writes, question.record, question.name)
  const answer = (isYes: boolean): void => {
    store.answer(question.id, isYes)
  }
  return (
    <Asked>
      <ConfirmDialog
        title={row === '' ? undoText(locale, 'ask_unnamed') : undoText(locale, 'ask', { row })}
        confirmLabel={undoText(locale, 'ask_yes')}
        cancelLabel={undoText(locale, 'ask_no')}
        pending={false}
        onConfirm={() => {
          answer(true)
        }}
        onCancel={() => {
          answer(false)
        }}
      >
        <p>
          {row === ''
            ? undoText(locale, 'ask_text_unnamed')
            : undoText(locale, 'ask_text', { row })}
        </p>
        <p>{undoText(locale, 'ask_cell')}</p>
        {question.canDelete === true ? null : (
          <p>{undoText(locale, question.canDelete === false ? 'ask_final' : 'ask_maybe_final')}</p>
        )}
      </ConfirmDialog>
    </Asked>
  )
}

/** Whatever has closed the window, the person is in the table again, on the cell they stood on. */
function Asked({ children }: { readonly children: ReactElement }): ReactElement {
  useEffect(
    () => () => {
      const { activeElement: focused } = document
      if (focused === null || focused === document.body) backToTable()
    },
    [],
  )
  return children
}
