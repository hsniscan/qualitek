import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

export interface CardShellProps {
  /** It has the whole screen: nothing else can be reached until it is closed. */
  readonly isFull: boolean
  readonly titleId: string
  readonly onClose: () => void
  readonly children: ReactNode
}

/** Beside the table a region of its own, with which the table goes on being used; on a small screen a window. */
export function CardShell({ isFull, ...rest }: CardShellProps): ReactElement {
  return isFull ? <FullShell {...rest} /> : <AsideShell {...rest} />
}

type ShellProps = Omit<CardShellProps, 'isFull'>

function AsideShell({ titleId, onClose, children }: ShellProps): ReactElement {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    // The table must not take it for one of its own.
    event.stopPropagation()
    onClose()
  }
  return (
    <aside className="record-card" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      {children}
    </aside>
  )
}

function FullShell({ titleId, onClose, children }: ShellProps): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  return (
    <dialog
      ref={dialogRef}
      className="record-card is-full"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      // A browser may close it anyway (Escape pressed twice).
      onClose={(event) => {
        if (!event.currentTarget.open) onClose()
      }}
    >
      {children}
    </dialog>
  )
}
