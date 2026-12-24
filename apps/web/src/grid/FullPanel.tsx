import { useId, useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { CloseIcon } from '../ui/icons.tsx'

export interface FullPanelProps {
  readonly title: string
  /** What closing it does, in words: it stands on the cross. */
  readonly closeLabel: string
  readonly onClose: () => void
  readonly foot: ReactNode
  readonly children: ReactNode
}

/** What stands beside the table on a large screen, on the whole of a small one. */
export function FullPanel(props: FullPanelProps): ReactElement {
  const { title, closeLabel, onClose, foot, children } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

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
      className="filter-panel"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A browser may close it anyway (Escape pressed twice).
      onClose={(event) => {
        if (!event.currentTarget.open) onClose()
      }}
    >
      <div className="filter-panel-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="filter-panel-close"
          aria-label={closeLabel}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <div className="filter-panel-body">{children}</div>
      <div className="filter-panel-foot">{foot}</div>
    </dialog>
  )
}
