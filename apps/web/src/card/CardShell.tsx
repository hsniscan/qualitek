import { wayOf } from '../grid/typing.ts'
import type { Way } from '../grid/write/steps.ts'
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
  /** Ctrl+Z and Ctrl+Y with the focus in the card. */
  readonly onStep: (way: Way) => void
  readonly children: ReactNode
}

/** Beside the table a region of its own, with which the table goes on being used; on a small screen a window. */
export function CardShell({ isFull, ...rest }: CardShellProps): ReactElement {
  return isFull ? <FullShell {...rest} /> : <AsideShell {...rest} />
}

type ShellProps = Omit<CardShellProps, 'isFull'>

/** True: it was taken. */
function steps(event: KeyboardEvent, onStep: ShellProps['onStep']): boolean {
  const way = event.defaultPrevented ? null : wayOf(event)
  if (way === null) return false
  event.preventDefault()
  if (!event.repeat) onStep(way)
  return true
}

function AsideShell({ titleId, onClose, onStep, children }: ShellProps): ReactElement {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (steps(event, onStep)) return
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

function FullShell({ titleId, onClose, onStep, children }: ShellProps): ReactElement {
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
      onKeyDown={(event) => {
        steps(event, onStep)
      }}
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
