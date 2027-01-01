import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react'
import type { MenuAt, RowAct } from '../row-acts.ts'
import '../../styles/grid-row-menu.css'

export interface RowMenuProps {
  /** Which row it is of: a menu that was opened on another one is seen to be. */
  readonly number: string
  readonly name: string
  readonly acts: readonly RowAct[]
  readonly at: MenuAt
  /** Pressing that closes it by itself. */
  readonly openerRef: RefObject<HTMLElement | null>
  /** The focus is to go back to the table. */
  readonly onClose: () => void
  readonly onAct: (act: RowAct) => void
}

/** So far it stays from the edge of the window. */
const EDGE = 8
const TAKES_FOCUS = 'a[href], button, input, select, textarea, [tabindex], [contenteditable]'

/** The press that closes the menu goes to what was pressed; where that takes no focus, it stays where it was led to. */
function keepFocusFrom(target: EventTarget | null): void {
  if (target instanceof Element && target.closest(TAKES_FOCUS) !== null) return
  const keep = (event: Event): void => {
    event.preventDefault()
  }
  window.addEventListener('mousedown', keep, { capture: true, once: true })
  const stop = (): void => {
    window.removeEventListener('mousedown', keep, true)
  }
  window.addEventListener('pointerup', stop, { capture: true, once: true })
}

/**
 * What can be done with the row (decision 0023, NK-3 §1). It takes the focus: a letter that is typed while it is open
 * goes into no cell.
 */
export function RowMenu(props: RowMenuProps): ReactElement {
  const { number, name, acts, at, openerRef, onClose, onAct } = props
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (menu === null) return
    const { offsetWidth: width, offsetHeight: height } = menu
    const { clientWidth, clientHeight } = document.documentElement
    const over = at.top - height
    const isOver = at.y + height + EDGE > clientHeight || (at.isAbove === true && over >= EDGE)
    const left = Math.max(EDGE, Math.min(at.x, clientWidth - width - EDGE))
    const top = Math.max(EDGE, isOver ? over : at.y)
    Object.assign(menu.style, { left: `${String(left)}px`, top: `${String(top)}px` })
  }, [at])
  const [isByKey] = useState(at.isByKey === true)
  useLayoutEffect(() => {
    const first = menuRef.current?.querySelector('button')
    first?.focus({ preventScroll: true, focusVisible: isByKey })
  }, [isByKey])

  const close = useRef(onClose)
  useLayoutEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const onPress = ({ target }: Event): void => {
      const isIn = (element: HTMLElement | null): boolean =>
        target instanceof Node && element?.contains(target) === true
      if (isIn(menuRef.current) || isIn(openerRef.current)) return
      close.current()
      keepFocusFrom(target)
    }
    const onResize = (): void => {
      close.current()
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('resize', onResize)
    }
  }, [openerRef])

  const onKeyDown = (event: KeyboardEvent): void => {
    const { key } = event
    // One key that is held down does one thing.
    if ((key === 'Enter' || key === ' ') && event.repeat) event.preventDefault()
    if (key === 'Enter' || key === ' ') return
    const buttons = [...(menuRef.current?.querySelectorAll('button') ?? [])]
    const from = buttons.findIndex((one) => one === document.activeElement)
    const to = {
      ...{ ArrowDown: from + 1, ArrowUp: from - 1 + buttons.length },
      ...{ Home: 0, End: buttons.length - 1 },
    }[key]
    if (to !== undefined) buttons[to % buttons.length]?.focus()
    else if (key === 'Escape' || key === 'Tab') onClose()
    else if (event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
  }
  const button = (act: RowAct): ReactElement => (
    <button
      key={act.id}
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={act.isApart === true ? 'row-act is-apart' : 'row-act'}
      aria-disabled={act.off !== undefined}
      onClick={() => {
        if (act.off === undefined) onAct(act)
      }}
    >
      {act.label}
      {act.off === undefined ? null : <span className="row-act-off">{act.off}</span>}
    </button>
  )
  const apart = acts.filter(({ isApart }) => isApart === true)
  const others = acts.filter(({ isApart }) => isApart !== true)
  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={number === '' ? name : `${name}, ${number}`}
      className="row-menu"
      onKeyDown={onKeyDown}
      // The key that has opened it asks the browser for its own menu as well.
      onContextMenu={(event) => {
        event.preventDefault()
      }}
    >
      {number === '' ? null : (
        <p className="row-menu-number" aria-hidden="true">
          {number}
        </p>
      )}
      {others.map(button)}
      {apart.length === 0 || others.length === 0 ? null : <hr />}
      {apart.map(button)}
    </div>
  )
}
