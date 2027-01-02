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

/** What can be changed. */
export const PencilIcon = (): ReactElement => <Icon path="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />

/** Something new. */
export const PlusIcon = (): ReactElement => <Icon path="M12 5v14M5 12h14" />

/** Something to try out. */
export const FlaskIcon = (): ReactElement => (
  <Icon path="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8" />
)

/** From the beginning again. */
export const RestartIcon = (): ReactElement => <Icon path="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5" />

/** Less of it. */
export const MinusIcon = (): ReactElement => <Icon path="M5 12h14" />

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

/** Out of its frame: more of it, elsewhere on the page. */
export const OpenIcon = (): ReactElement => (
  <Icon path="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" />
)

/** An office block: a company account. */
export const BuildingIcon = (): ReactElement => (
  <Icon path="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3" />
)

/** Two people. */
export const PeopleIcon = (): ReactElement => (
  <Icon path="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
)

/** One person: what is theirs alone. */
export const PersonIcon = (): ReactElement => (
  <Icon path="M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 20a7 7 0 0 1 14 0" />
)

/** An envelope: an invitation. */
export const MailIcon = (): ReactElement => <Icon path="M4 6h16v12H4zM4 7l8 6 8-6" />

/** A shield: what a role opens. */
export const ShieldIcon = (): ReactElement => (
  <Icon path="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9 12l2 2 4-4" />
)

/** Two sliders: settings. */
export const SlidersIcon = (): ReactElement => (
  <Icon path="M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM5 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0z" />
)

/** An "i" in a circle: what this is. */
export const InfoIcon = (): ReactElement => (
  <Icon path="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.01" />
)

/** A mark of exclamation in a circle: what stands here does not fit. */
export const AlertIcon = (): ReactElement => (
  <Icon path="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V13M12 16.5v.01" />
)

/** A clock: waiting for someone. */
export const ClockIcon = (): ReactElement => (
  <Icon path="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2" />
)

/** A list opens below. */
export const ChevronDownIcon = (): ReactElement => <Icon path="M6 9l6 6 6-6" />

/** One is chosen of several. */
export const SortUpIcon = (): ReactElement => <Icon path="M12 19V5M6 11l6-6 6 6" />

/** From the last to the first. */
export const SortDownIcon = (): ReactElement => <Icon path="M12 5v14M6 13l6 6 6-6" />

export const UpDownIcon = (): ReactElement => <Icon path="M8 9l4-4 4 4M8 15l4 4 4-4" />

/** The chosen one. */
export const CheckIcon = (): ReactElement => <Icon path="M5 12l5 5 9-10" />

/** A tick in a circle: it was done. */
export const DoneIcon = (): ReactElement => (
  <Icon path="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12.2l2.5 2.5 4.5-5" />
)

/** A triangle: it cannot be done this way. */
export const WarningIcon = (): ReactElement => (
  <Icon path="M12 4L2.8 19.5h18.4zM12 10v4.5M12 17v.01" />
)

/** Three lines: the menu. */
export const MenuIcon = (): ReactElement => <Icon path="M4 7h16M4 12h16M4 17h16" />

/** Two links of a chain: the address of what is on screen. */
export const ChainIcon = (): ReactElement => (
  <Icon path="M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
)

/** An arrow turning back over a box: what was put away can come out again. */
export const PutBackIcon = (): ReactElement => (
  <Icon path="M3 14v6h18v-6M9 3L5 7l4 4M5 7h8a4 4 0 0 1 4 4v5" />
)

/** An arrow into a tray: it comes down as a file. */
export const DownloadIcon = (): ReactElement => (
  <Icon path="M12 4v11M7.5 10.5L12 15l4.5-4.5M4 16v4h16v-4" />
)

/** A table by its columns. */
export const ColumnsIcon = (): ReactElement => <Icon path="M4 5h16v14H4zM9.3 5v14M14.7 5v14" />

export const CloseIcon = (): ReactElement => <Icon path="M6 6l12 12M18 6L6 18" />

/** Done again. */
export const RedoIcon = (): ReactElement => <Icon path="M15 5l5 5-5 5M20 10H9a5 5 0 0 0 0 10h2" />

/** Out of the door: signing out. */
export const SignOutIcon = (): ReactElement => <Icon path="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />
