import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Held } from './hold.ts'

export interface ConfirmDialogProps {
  readonly title: string
  readonly children: ReactNode
  /** Null: there is nothing to confirm any more, only to close. */
  readonly confirmLabel: string | null
  readonly cancelLabel: string
  /** The confirmed action is running (confirmLabel says so): buttons and Escape wait for it. */
  readonly pending: boolean
  /** The element that says why it cannot be confirmed now. */
  readonly closedBy?: string | null
  /**
   * Where a press may have been meant for something else (ui/hold.ts): asked of each on the button that confirms, and
   * without it nothing comes of the press. Whoever wants to leave can at once: with the other button, or Escape.
   */
  readonly held?: Held | undefined
  /**
   * The other button has come in place of something else as well: what stands over it is to be read first. No press on
   * it makes that longer.
   */
  readonly isCancelHeld?: boolean
  /** To confirm it deletes a record: the button is red. */
  readonly isDeleting?: boolean
  /** More to read than a question. */
  readonly wide?: boolean
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/**
 * A question before something that cannot be taken back by itself. Shown for as long as it is
 * rendered. The browser's own modal dialog keeps the keyboard inside, closes on Escape and gives
 * focus back; focus starts on the button that changes nothing.
 */
export function ConfirmDialog(props: ConfirmDialogProps): ReactElement {
  const { title, children, confirmLabel, cancelLabel, pending, onConfirm, onCancel } = props
  const { closedBy = null, wide = false, held, isCancelHeld = false, isDeleting = false } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmClass = [
    'button-primary button-link',
    ...(isDeleting ? ['button-danger'] : []),
    ...(closedBy === null ? [] : ['button-closed']),
  ].join(' ')
  const [closings, setClosings] = useState(0)
  const titleId = useId()
  const textId = useId()
  const isTaken = (): boolean => held === undefined || held.take()
  const isCancelClosed = pending || (isCancelHeld && held?.isHeld === true)

  // A layout effect: closing gives focus back before the page's own effects move it on.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

  // The browser has closed it, and whoever asks has not let it go: it is there again at once. What comes of it is to be
  // read, and nothing else is begun meanwhile.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (closings === 0 || dialog === null || dialog.open) return
    dialog.showModal()
    cancelRef.current?.focus()
  }, [closings])

  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={wide ? 'dialog dialog-wide' : 'dialog'}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onCancel()
      }}
      // A browser may close it anyway (Escape pressed twice, the way back of a phone): the page must know it is gone.
      onClose={({ currentTarget: dialog }) => {
        if (dialog.open) return
        onCancel()
        setClosings((times) => times + 1)
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div id={textId}>{children}</div>
      <p role="status" className="visually-hidden">
        {pending ? confirmLabel : null}
      </p>
      <div
        className="dialog-actions"
        onKeyDown={(event) => {
          // A key that is held down is one press.
          if ((event.key === 'Enter' || event.key === ' ') && event.repeat) event.preventDefault()
        }}
      >
        {confirmLabel === null ? null : (
          <button
            type="button"
            className={confirmClass}
            // Not `disabled`: the pressed button would lose focus, and the dialog with it.
            aria-disabled={pending || closedBy !== null || held?.isHeld === true}
            aria-describedby={closedBy ?? undefined}
            onClick={() => {
              if (isTaken() && !pending && closedBy === null) onConfirm()
            }}
          >
            {confirmLabel}
          </button>
        )}
        <button
          ref={cancelRef}
          type="button"
          className="button-secondary"
          aria-disabled={isCancelClosed}
          onClick={() => {
            if (!isCancelClosed) onCancel()
          }}
        >
          {cancelLabel}
        </button>
      </div>
    </dialog>
  )
}
