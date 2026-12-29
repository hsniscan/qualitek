import type { ReactElement } from 'react'
import { SortDownIcon, SortUpIcon } from '../ui/icons.tsx'

export interface StepButtonsProps {
  readonly up: string
  readonly down: string
  readonly canStep: (way: -1 | 1) => boolean
  readonly onStep: (way: -1 | 1) => void
}

/** "Bir yukarı" and "Bir aşağı", for whoever does not drag. */
export function StepButtons({ up, down, canStep, onStep }: StepButtonsProps): ReactElement {
  return (
    <div className="layout-steps">
      {([-1, 1] as const).map((way) => (
        <button
          key={way}
          type="button"
          className="button-secondary"
          // Not `disabled`: whoever has just moved it here keeps the focus.
          aria-disabled={!canStep(way)}
          onClick={() => {
            if (canStep(way)) onStep(way)
          }}
        >
          {way === 1 ? <SortDownIcon /> : <SortUpIcon />}
          {way === 1 ? down : up}
        </button>
      ))}
    </div>
  )
}
