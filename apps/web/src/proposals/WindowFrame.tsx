import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react'
import '../styles/proposals.css'

export interface WindowFrameProps {
  readonly title: string
  readonly about?: string
  /** Something else stands in it from now on: whoever listens is told its title. */
  readonly step: string
  readonly titleRef: RefObject<HTMLHeadingElement | null>
  /** Values are on their way: it stays until that has ended. */
  readonly isBusy: boolean
  readonly onClose: () => void
  readonly foot: ReactNode
  readonly children: ReactNode
}

/** A window of values that wait for a yes, over the table. */
export function WindowFrame(props: WindowFrameProps): ReactElement {
  const { title, about, step, titleRef, isBusy, onClose, foot, children } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const isThere = useRef(true)
  useLayoutEffect(() => {
    isThere.current = true
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      isThere.current = false
      dialog?.close()
    }
  }, [])
  useEffect(() => {
    titleRef.current?.focus()
  }, [step, titleRef])
  useEffect(() => {
    if (!isBusy) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isBusy])
  return (
    <dialog
      ref={dialogRef}
      className="dialog proposals-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Of this window, and not of a question over it.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        if (!isBusy) onClose()
      }}
      onClose={({ currentTarget: dialog, target }) => {
        if (target !== dialog || dialog.open || !isThere.current) return
        // The browser closes it all the same when Escape is pressed twice.
        if (isBusy) dialog.showModal()
        else onClose()
      }}
    >
      <header>
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        {about === undefined ? null : <p className="proposals-help">{about}</p>}
      </header>
      <div className="proposals-body">{children}</div>
      <footer className="dialog-actions">{foot}</footer>
    </dialog>
  )
}

export function Press({
  label,
  isMain = false,
  isOff = false,
  onPress,
}: {
  readonly label: string
  readonly isMain?: boolean
  readonly isOff?: boolean
  readonly onPress: () => void
}): ReactElement {
  return (
    <button
      type="button"
      className={isMain ? 'button-primary' : 'button-secondary'}
      // Not `disabled`: the pressed button would lose focus, and the window with it.
      aria-disabled={isOff}
      onClick={() => {
        if (!isOff) onPress()
      }}
    >
      {label}
    </button>
  )
}
