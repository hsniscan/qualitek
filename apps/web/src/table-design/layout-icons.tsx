import type { ReactElement } from 'react'

// Two signs of the order of the columns, drawn as those of ui/icons.tsx: they only decorate.

function Icon({
  path,
  width = '1.8',
}: {
  readonly path: string
  readonly width?: string
}): ReactElement {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

/** Six dots: what is held to drag the row. */
export const GripIcon = (): ReactElement => (
  <Icon width="2.6" path="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
)

/** It stays as it is. */
export const LockIcon = (): ReactElement => (
  <Icon path="M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3" />
)
