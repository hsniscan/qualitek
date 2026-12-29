import { useId, type ReactElement, type ReactNode } from 'react'
import { ChevronDownIcon } from '../ui/icons.tsx'
import type { Fold } from './folded-boxes.ts'

export interface BoxProps {
  /** Beside the title. */
  readonly about?: string
  readonly children: ReactNode
}

/** A white box of the card without a name of its own: it needs none, or the tab has said it. */
export function Box({ about, children }: BoxProps): ReactElement {
  return (
    <div className="record-box">
      {about === undefined ? null : (
        <div className="record-box-head">
          <span className="muted">{about}</span>
        </div>
      )}
      {children}
    </div>
  )
}

export interface NamedBoxProps extends BoxProps {
  readonly title: string
  readonly fold: Fold
  /** What is drawn under the name also while it is folded: values that wait for this person. */
  readonly stays?: ReactNode
}

/** One with its heading, which is pressed to fold it: only the name is left. */
export function NamedBox({ title, about, fold, stays, children }: NamedBoxProps): ReactElement {
  const headingId = useId()
  const { isFolded, onTurn } = fold
  return (
    <section className="record-box" aria-labelledby={headingId}>
      <div className="record-box-head is-named">
        <h3 id={headingId}>
          <button type="button" className="record-fold" aria-expanded={!isFolded} onClick={onTurn}>
            {title}
            <ChevronDownIcon />
          </button>
        </h3>
        {about === undefined || isFolded ? null : <span className="muted">{about}</span>}
      </div>
      {isFolded ? stays : children}
    </section>
  )
}

/** One sentence instead of what a box has. */
export const BoxNote = ({ children }: { readonly children: ReactNode }): ReactElement => (
  <p className="record-note">{children}</p>
)
