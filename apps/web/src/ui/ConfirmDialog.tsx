import { useEffect, useId, useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'

export interface ConfirmDialogProps {
  readonly title: string
  readonly children: ReactNode
  readonly confirmLabel: string
  readonly cancelLabel: string
  /** The confirmed action is running (confirmLabel says so): buttons and Escape wait for it. */
  readonly pending: boolean
  /** The element that says why it cannot be confirmed now. */
  readonly closedBy?: string | null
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
  const { closedBy = null, wide = false } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmClass = `button-primary button-link${closedBy === null ? '' : ' button-closed'}`
  const titleId = useId()
  const textId = useId()

  // A layout effect: closing gives focus back before the page's own effects move it on.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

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
      // A browser may close it anyway (Escape pressed twice): the page must know it is gone.
      onClose={(event) => {
        if (!event.currentTarget.open) onCancel()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div id={textId}>{children}</div>
      <p role="status" className="visually-hidden">
        {pending ? confirmLabel : null}
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          className={confirmClass}
          // Not `disabled`: the pressed button would lose focus, and the dialog with it.
          aria-disabled={pending || closedBy !== null}
          aria-describedby={closedBy ?? undefined}
          onClick={() => {
            if (!pending && closedBy === null) onConfirm()
          }}
        >
          {confirmLabel}
        </button>
        <button
          ref={cancelRef}
          type="button"
          className="button-secondary"
          aria-disabled={pending}
          onClick={() => {
            if (!pending) onCancel()
          }}
        >
          {cancelLabel}
        </button>
      </div>
    </dialog>
  )
}
