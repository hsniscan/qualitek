import { useState, type PointerEvent, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { OpenIcon } from '../ui/icons.tsx'
import type { CellContext } from './cell-value.ts'
import { keepFocus } from './StatusRow.tsx'

export interface CardButtonProps extends Pick<CellContext, 't'> {
  readonly onOpen: () => void
  readonly isShown: boolean
}

interface TipAt {
  /** Over the table and not in it, where the edge of the cell would cut it off. */
  readonly frame: Element
  readonly left: number
  readonly top: number
}

const GAP = 6

function tipOf(button: Element): TipAt | null {
  const frame = button.closest('.grid-frame')
  if (frame === null) return null
  const [at, around] = [button, frame].map((one) => one.getBoundingClientRect())
  if (at === undefined || around === undefined) return null
  return { frame, left: at.left - around.left, top: at.bottom - around.top + GAP }
}

/** For the mouse: seen in the row that is under it, and in the one they are in. A key and the menu do the same. */
export function CardButton({ t, onOpen, isShown }: CardButtonProps): ReactElement {
  const [tip, setTip] = useState<TipAt | null>(null)
  const hide = (): void => {
    setTip(null)
  }
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        className={isShown ? 'grid-card-open is-shown' : 'grid-card-open'}
        aria-label={t('grid_card')}
        // The press chooses the cell it lies in, as any there (use-grid-press.ts): the focus belongs to that.
        onMouseDown={keepFocus}
        onPointerEnter={({ currentTarget }: PointerEvent) => {
          setTip(tipOf(currentTarget))
        }}
        onPointerLeave={hide}
        onClick={() => {
          hide()
          onOpen()
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
        }}
      >
        <OpenIcon />
      </button>
      {tip === null
        ? null
        : createPortal(
            // What it says is the name of the button, and the key for it.
            <div
              className="grid-card-tip"
              aria-hidden="true"
              style={{ left: tip.left, top: tip.top }}
            >
              {t('grid_card_hint')}
            </div>,
            tip.frame,
          )}
    </>
  )
}
