import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'

export interface PopupProps {
  readonly className?: string
  readonly buttonClass: string
  readonly button: ReactNode
  /** Under the mouse: of a button that may show an icon alone. */
  readonly title?: string
  /** What the box is called; the button says more, such as what the filter is set to. */
  readonly name: string
  /** The button gives way where there is no room, down to this width; without it, not at all. */
  readonly least?: number | undefined
  /** The keys that open it as well. */
  readonly shortcut?: string
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
  /** Drawn only while it is open; the focus goes to the first thing in it that takes one. */
  readonly children: ReactNode
}

const FOCUSABLE = 'input, select, button, [tabindex="0"]'

/**
 * A button with a box of controls under it, opened from outside as well. Escape gives the focus back; a
 * press outside and leaving it with the keyboard close it (as ui/Disclosure.tsx, which keeps to itself
 * whether it is open).
 */
export function Popup(props: PopupProps): ReactElement {
  const { className = '', buttonClass, button, name, shortcut, open, onOpen, children } = props
  const { least } = props
  const givesWay = least === undefined ? '' : 'gives-way'
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [isAtEnd, setIsAtEnd] = useState(false)
  const boxId = useId()

  useLayoutEffect(() => {
    if (!open) return
    boxRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    // Beside the edge of the window it opens to the other side.
    const [root, box] = [rootRef.current, boxRef.current]
    if (root === null || box === null) return
    setIsAtEnd(root.getBoundingClientRect().left + box.offsetWidth > window.innerWidth)
  }, [open])

  // A press that began inside may end outside, and what was pressed may be gone by the time it ends.
  const isPressing = useRef(false)
  useEffect(() => {
    if (!open) return undefined
    const onPress = (event: Event): void => {
      isPressing.current = true
      const { target } = event
      if (target instanceof Node && rootRef.current?.contains(target) !== true) onOpen(false)
    }
    const onRelease = (): void => {
      isPressing.current = false
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('click', onRelease)
    document.addEventListener('pointercancel', onRelease)
    return () => {
      isPressing.current = false
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('click', onRelease)
      document.removeEventListener('pointercancel', onRelease)
    }
  }, [open, onOpen])

  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    if (!open || isPressing.current) return
    if (next instanceof Node && rootRef.current?.contains(next) !== true) onOpen(false)
  }
  const onKeyDown = useCallback(
    (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !open) return
      event.preventDefault()
      event.stopPropagation()
      buttonRef.current?.focus()
      onOpen(false)
    },
    [open, onOpen],
  )
  const box = ['popover', 'filter-box', ...(isAtEnd ? ['is-at-end'] : [])].join(' ')
  return (
    <div
      ref={rootRef}
      className={['filter-popup', givesWay, className].filter((one) => one !== '').join(' ')}
      style={least === undefined ? undefined : { minWidth: least }}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    >
      <button
        ref={buttonRef}
        type="button"
        className={buttonClass}
        title={props.title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts={shortcut}
        aria-controls={open ? boxId : undefined}
        onClick={() => {
          onOpen(!open)
        }}
      >
        {button}
      </button>
      {open ? (
        <div ref={boxRef} id={boxId} className={box} role="dialog" aria-label={name}>
          {children}
        </div>
      ) : null}
    </div>
  )
}
