import type { ReactElement, ReactNode, RefObject } from 'react'

export interface SectionCardProps {
  /** Id of the heading, unique on the page; the section is named by it. */
  readonly headingId: string
  readonly title: ReactNode
  /** Beside the title: a role, a status label. */
  readonly aside?: ReactNode
  /** On the right of the header: one button or link. */
  readonly action?: ReactNode
  /** Before the title: an IconTile. */
  readonly icon?: ReactNode
  /** For moving focus to the heading once something has gone through. */
  readonly headingRef?: RefObject<HTMLHeadingElement | null>
  /**
   * "strip": a tinted header over rows that fill the card (RowList, or a sentence in `card-note`).
   * "plain": the heading and everything under it share the card's padding.
   */
  readonly header?: 'strip' | 'plain'
  readonly className?: string
  readonly 'data-account'?: string
  readonly children: ReactNode
}

/** A white card with a heading: one company account, the packages of a project, its people. */
export function SectionCard(props: SectionCardProps): ReactElement {
  const { headingId, title, aside, action, icon, headingRef, header = 'plain', children } = props
  return (
    <section
      className={['card', `card-${header}`, props.className].filter(Boolean).join(' ')}
      data-account={props['data-account']}
      aria-labelledby={headingId}
    >
      <div className="card-header">
        {icon}
        <div className="card-title">
          <h2 id={headingId} ref={headingRef} tabIndex={headingRef === undefined ? undefined : -1}>
            {title}
          </h2>
          {aside}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
