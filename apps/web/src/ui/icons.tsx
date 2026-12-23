import type { ReactElement } from 'react'

// Inline SVG icons (decision 0015, section 5: no icon library). They only decorate: every icon
// stands next to a text or in a control that has its own aria-label, so screen readers skip them.
// The colour is the text colour around them. Another icon is one more path here.

function Icon({ path }: { readonly path: string }): ReactElement {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

/** Four squares: the project list. */
export const GridIcon = (): ReactElement => (
  <Icon path="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
)

/** Something new. */
export const PlusIcon = (): ReactElement => <Icon path="M12 5v14M5 12h14" />

/** The row leads to a page. */
export const ChevronRightIcon = (): ReactElement => <Icon path="M9 5l7 7-7 7" />

/** The way back. */
export const ChevronLeftIcon = (): ReactElement => <Icon path="M15 5l-7 7 7 7" />

/** A box: a ready-made package. */
export const PackageIcon = (): ReactElement => (
  <Icon path="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8" />
)

/** An arrow turning back: undo. */
export const UndoIcon = (): ReactElement => <Icon path="M9 5L4 10l5 5M4 10h11a5 5 0 0 1 0 10h-2" />

/** An office block: a company account. */
export const BuildingIcon = (): ReactElement => (
  <Icon path="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3" />
)

/** Two people. */
export const PeopleIcon = (): ReactElement => (
  <Icon path="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
)

/** A key: what a role opens. */
export const KeyIcon = (): ReactElement => (
  <Icon path="M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l9-9M16 7l3 3" />
)

/** A clock: waiting for someone. */
export const ClockIcon = (): ReactElement => (
  <Icon path="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2" />
)
