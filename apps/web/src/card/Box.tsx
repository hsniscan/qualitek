import { useId, type ReactElement, type ReactNode } from 'react'

export interface BoxProps {
  /** Left out or empty: the box has no name of its own, or the tab has said it. */
  readonly title?: string
  /** Beside the title. */
  readonly about?: string
  readonly children: ReactNode
}

/** A white box of the card with its heading. */
export function Box({ title = '', about, children }: BoxProps): ReactElement {
  const headingId = useId()
  if (title === '')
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
  return (
    <section className="record-box" aria-labelledby={headingId}>
      <div className="record-box-head">
        <h3 id={headingId}>{title}</h3>
        {about === undefined ? null : <span className="muted">{about}</span>}
      </div>
      {children}
    </section>
  )
}

/** One sentence instead of what a box has. */
export const BoxNote = ({ children }: { readonly children: ReactNode }): ReactElement => (
  <p className="record-note">{children}</p>
)
