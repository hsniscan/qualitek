import { useId, type ReactElement, type ReactNode } from 'react'
import type { Translate } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import type { Share } from './closing.ts'

// The one box this page is made of, and the line of boxes for the reasons under them.

export interface RightBoxProps {
  readonly label: ReactNode
  /** Where the column says what the box is about, its name is for screen readers. */
  readonly name?: string
  readonly share: Share
  /** The element that says why it is closed; it stays reachable, so the reason is heard. */
  readonly closedBy?: string | null
  readonly describedBy?: string | undefined
  readonly onChange: (on: boolean) => void
}

export function RightBox(props: RightBoxProps): ReactElement {
  const { label, name, share, closedBy = null, describedBy, onChange } = props
  const closed = closedBy !== null
  return (
    <label className={closed ? 'right-box right-box-closed' : 'right-box'}>
      <input
        ref={(element) => {
          if (element !== null) element.indeterminate = share === 'some'
        }}
        type="checkbox"
        aria-label={name}
        checked={share === 'all'}
        // Not `disabled`, as in people/RoleFields.
        aria-disabled={closed}
        aria-describedby={idList(closedBy, describedBy)}
        onChange={() => {
          // Partly on goes off: a press that can be meant both ways must not give anything.
          if (!closed) onChange(share === 'none')
        }}
      />
      {label === null ? null : <span>{label}</span>}
    </label>
  )
}

/** Opens and closes what is under it. The words before `children` are for screen readers. */
export function Disclosure({
  open,
  controls,
  about,
  onToggle,
  children,
}: {
  readonly open: boolean
  readonly controls: string
  readonly about?: string
  readonly onToggle: () => void
  readonly children: ReactNode
}): ReactElement {
  return (
    <button
      type="button"
      className="disclosure"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
    >
      {about === undefined ? null : <span className="visually-hidden">{about}</span>} {children}
    </button>
  )
}

/** Why pale boxes near it are closed. */
export function CannotGive({
  t,
  id,
}: {
  readonly t: Translate
  readonly id: string
}): ReactElement {
  return (
    <p id={id} className="role-hint">
      {t('roles_cannot_give')}
    </p>
  )
}

export function Lines({
  lines,
}: {
  readonly lines: readonly { readonly term: string; readonly items: readonly string[] }[]
}): ReactElement | null {
  const id = useId()
  if (lines.length === 0) return null
  return (
    <dl className="effect-lines">
      {lines.map(({ term, items }) => (
        <div key={`${id}${term}`}>
          <dt>{term}</dt>
          {items.map((item) => (
            <dd key={item}>{item}</dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

/** What was asked about cannot be changed until the answer is there; the page shows that it waits. */
export function Busy({
  busy,
  children,
}: {
  readonly busy: boolean
  readonly children: ReactNode
}): ReactElement {
  return (
    <div className={busy ? 'role-busy' : undefined} aria-busy={busy}>
      {children}
    </div>
  )
}
