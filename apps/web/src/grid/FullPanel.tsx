import {
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react'
import { CloseIcon } from '../ui/icons.tsx'

export interface FullPanelProps {
  readonly title: string
  /** Where the focus goes when another page has come under the same panel. */
  readonly titleRef?: RefObject<HTMLHeadingElement | null>
  /** Under the title; empty: nothing. */
  readonly about?: string
  /** What closing it does, in words: it stands on the cross. */
  readonly closeLabel: string
  readonly onClose: () => void
  readonly foot?: ReactNode
  /** Over the title: the way back, where the panel has more than one page. */
  readonly above?: ReactNode
  /** Under the title, from edge to edge; it stays there while the rest moves. */
  readonly bands?: ReactNode
  /** Over the foot, and over the end of what is in the panel: nothing moves when it comes. */
  readonly notes?: ReactNode
  /** Where there is room for both, it stands at the side and the table is seen beside it. */
  readonly isAside?: true
  /** Something in it may have to be asked about first: closed by the browser alone, it is still there. */
  readonly isAskedFirst?: true
  readonly onKeyDownCapture?: (event: KeyboardEvent) => void
  readonly children: ReactNode
}

/** What stands beside the table on a large screen, on the whole of a small one. A window of its own on both. */
export function FullPanel(props: FullPanelProps): ReactElement {
  const { title, about = '', closeLabel, onClose, foot, notes, isAside, children } = props
  const { isAskedFirst, onKeyDownCapture, above, bands, titleRef } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const isPressedBeside = useRef(false)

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
      className={isAside === true ? 'filter-panel is-aside' : 'filter-panel'}
      aria-labelledby={titleId}
      onKeyDownCapture={onKeyDownCapture}
      onCancel={(event) => {
        // That of a window in it comes by here too.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      // A browser may close it anyway (Escape pressed twice).
      onClose={(event) => {
        if (event.currentTarget.open) return
        if (isAskedFirst === true) event.currentTarget.showModal()
        onClose()
      }}
      onMouseDown={(event) => {
        isPressedBeside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // Beside the panel, and not only let go of there: whoever marks a text in it often ends outside.
        const isBeside = isPressedBeside.current && event.target === event.currentTarget
        if (isAside === true && isBeside) onClose()
      }}
    >
      <div className="filter-panel-head">
        <div className="filter-panel-title">
          {above}
          <h2 ref={titleRef} id={titleId} tabIndex={titleRef === undefined ? undefined : -1}>
            {title}
          </h2>
          {about === '' ? null : <p className="muted">{about}</p>}
        </div>
        <button
          type="button"
          className="filter-panel-close"
          aria-label={closeLabel}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {bands}
      <div className="filter-panel-body">{children}</div>
      {notes === undefined ? null : <div className="filter-panel-notes">{notes}</div>}
      {foot === undefined ? null : <div className="filter-panel-foot">{foot}</div>}
    </dialog>
  )
}
