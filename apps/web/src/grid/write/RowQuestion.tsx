import { useId, useLayoutEffect, useRef, type ReactElement } from 'react'
import type { Locale } from '../../messages.ts'
import { pageText } from './messages-page.ts'
import { useQuiet } from './use-quiet.ts'

export interface RowQuestionProps {
  readonly locale: Locale
  /** Nothing in the row keeps it from being saved. */
  readonly canSave: boolean
  readonly onSave: () => void
  /** It stays in the table as it is, and is said not to be saved. */
  readonly onKeep: () => void
  readonly onDiscard: () => void
  readonly onStay: () => void
}

/** On the way from the page of a row in which something was typed. */
export function RowQuestion(props: RowQuestionProps): ReactElement {
  const { locale, canSave, onSave, onKeep, onDiscard, onStay } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const stayRef = useRef<HTMLButtonElement>(null)
  const quiet = useQuiet()
  const titleId = useId()
  const textId = useId()
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    stayRef.current?.focus()
    return () => {
      dialog?.close()
    }
  }, [])
  const pressed = (work: () => void) => (): void => {
    if (!quiet.isNow()) work()
  }
  return (
    <dialog
      ref={dialogRef}
      className="dialog row-question"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault()
        onStay()
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onStay()
      }}
    >
      <h2 id={titleId}>{pageText(locale, 'leaving')}</h2>
      <p id={textId}>{pageText(locale, canSave ? 'leaving_text' : 'leaving_half')}</p>
      <div className="row-question-actions">
        <button
          type="button"
          className="button-primary"
          onClick={pressed(canSave ? onSave : onKeep)}
        >
          {pageText(locale, canSave ? 'save' : 'keep')}
        </button>
        <button type="button" className="button-secondary" onClick={pressed(onDiscard)}>
          {pageText(locale, 'discard')}
        </button>
        <button ref={stayRef} type="button" className="button-secondary" onClick={pressed(onStay)}>
          {pageText(locale, 'back')}
        </button>
      </div>
    </dialog>
  )
}
