import { useState, type ReactElement, type ReactNode } from 'react'

/** Rows few people need, behind a heading; drawn only once it is opened. */
export function Collapsed({
  title,
  level = 3,
  children,
}: {
  readonly title: string
  /** One below the heading of the card it is in. */
  readonly level?: 3 | 4
  readonly children: ReactNode
}): ReactElement {
  const [open, setOpen] = useState(false)
  const Heading = level === 4 ? 'h4' : 'h3'
  return (
    <details
      className="collapsed"
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
    >
      <summary>
        <Heading>{title}</Heading>
      </summary>
      {open ? children : null}
    </details>
  )
}
