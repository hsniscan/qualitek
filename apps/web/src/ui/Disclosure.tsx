import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

export interface DisclosureProps {
  readonly className: string
  readonly buttonClass: string
  /** What the button says; a drawing in it is not read out. */
  readonly button: ReactNode
  /** Its whole name, where the words on it may be cut. */
  readonly label?: string
  /** Where the focus goes once a link of the list was followed; without it, back to the button. */
  readonly onFollow?: () => void
  /** Drawn only while it is open. */
  readonly children: ReactNode
}

/**
 * A button that opens a list of links under it: not a select box, so the keyboard walks through it
 * with Tab. Escape closes it and gives the focus back; so do a press outside, following a link and
 * leaving it with the keyboard.
 */
export function Disclosure(props: DisclosureProps): ReactElement {
  const { className, buttonClass, button, label, onFollow, children } = props
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const closeBack = useCallback(() => {
    setOpen(false)
    buttonRef.current?.focus()
  }, [])

  // A press outside closes it once it is over, not when it begins: on a phone the list stands among
  // what is pressed, and closing it would move that away from under the finger.
  const pressing = useRef(false)
  useEffect(() => {
    if (!open) return undefined
    const onPress = (): void => {
      pressing.current = true
    }
    const onRelease = (event: Event): void => {
      pressing.current = false
      const { type, target } = event
      if (
        type === 'click' &&
        target instanceof Node &&
        // What was pressed inside may be gone by now (a retry button), and is not outside for that.
        target.isConnected &&
        rootRef.current?.contains(target) !== true
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('pointercancel', onRelease)
    document.addEventListener('click', onRelease)
    return () => {
      pressing.current = false
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('pointercancel', onRelease)
      document.removeEventListener('click', onRelease)
    }
  }, [open])

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!open || event.key !== 'Escape') return
    // Only the list: a dialog around it stays.
    event.preventDefault()
    event.stopPropagation()
    closeBack()
  }
  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    if (pressing.current) return
    if (next instanceof Node && rootRef.current?.contains(next) !== true) setOpen(false)
  }
  /** followLink() has moved the page; a link opened in another tab leaves the list open. */
  const onClick = (event: MouseEvent): void => {
    if (!event.defaultPrevented) return
    closeBack()
    onFollow?.()
  }

  return (
    <div ref={rootRef} className={className} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClass}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label}
        title={label}
        onClick={() => {
          setOpen(!open)
        }}
      >
        {button}
      </button>
      {open ? (
        <div id={panelId} className="popover" onClick={onClick}>
          {children}
        </div>
      ) : null}
    </div>
  )
}
