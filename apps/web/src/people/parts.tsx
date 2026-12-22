import { useState, type ReactElement, type ReactNode } from 'react'
import type { Translate } from '../messages.ts'
import { StatusTag } from '../ui/parts.tsx'
import type { Said } from './use-page-voice.ts'

// Pieces both people pages are built from.

/** Ids for aria-describedby; undefined when there is nothing to point at. */
export const idList = (...ids: readonly (string | null | undefined)[]): string | undefined => {
  const present = ids.filter((id) => id !== null && id !== undefined)
  return present.length === 0 ? undefined : present.join(' ')
}

export interface ActionButtonProps {
  readonly kind: 'primary' | 'secondary' | 'quiet'
  readonly id?: string | undefined
  readonly icon?: ReactNode
  /** What the action is about (a name in the row), read out after the button's own text. */
  readonly about?: string | undefined
  /** The element that says why it cannot be used now; the button stays where it is, closed. */
  readonly closedBy?: string | null | undefined
  readonly pending?: boolean
  readonly onPress: () => void
  readonly children: ReactNode
}

/** Not `disabled` when closed: it can be reached with the keyboard, so the reason is heard. */
export function ActionButton(props: ActionButtonProps): ReactElement {
  const { kind, id, icon, about, closedBy, pending = false, onPress, children } = props
  const closed = closedBy !== null && closedBy !== undefined
  const className = `button-${kind} button-link${closed ? ' button-closed' : ''}`
  return (
    <button
      type="button"
      id={id}
      className={className}
      aria-disabled={closed || pending ? true : undefined}
      aria-describedby={idList(about, closedBy)}
      onClick={() => {
        if (!closed && !pending) onPress()
      }}
    >
      {icon}
      {children}
    </button>
  )
}

/** Name and what stands under it: two people can have the same name, but not the same email. */
export const aboutPerson = (nameId: string): string => `${nameId} ${detailId(nameId)}`
const detailId = (nameId: string): string => `${nameId}-detail`

/** Who a question is about, name and email together. */
export interface PersonLineProps {
  readonly person: { readonly displayName: string; readonly email: string }
}
export function PersonLine({ person }: PersonLineProps): ReactElement {
  return (
    <p className="question-person">
      <span className="item-row-name">{person.displayName}</span>{' '}
      <span className="muted">{person.email}</span>
    </p>
  )
}

export interface PersonRowProps {
  readonly nameId: string
  readonly name: ReactNode
  /** Beside the name: "Siz", "Hesap sahibi", a state. */
  readonly tags?: ReactNode
  /** Under the name, quieter. */
  readonly detail?: ReactNode
  /** The middle: roles and party, projects. */
  readonly facts?: ReactNode
  readonly actions?: ReactNode
  /** Under the row: why its buttons are closed. */
  readonly note?: { readonly id: string; readonly text: string } | null
  /** Under the row, for the eye: the change it was about has gone through. */
  readonly saved?: string | null
  /** Under everything: the form that was opened from the row. */
  readonly children?: ReactNode
}

/** One person, invitation or party: who on the left, what in the middle, what to do on the right. */
export function PersonRow(props: PersonRowProps): ReactElement {
  const { nameId, name, tags, detail, facts, actions, note = null, saved = null } = props
  return (
    <li className="person-row">
      <div className="person-who">
        <span className="person-name">
          <span id={nameId} className="item-row-name">
            {name}
          </span>{' '}
          {tags}
        </span>{' '}
        {detail === undefined ? null : (
          <span id={detailId(nameId)} className="item-row-detail">
            {detail}
          </span>
        )}
      </div>{' '}
      <div className="person-facts">{facts}</div>{' '}
      {actions === undefined ? null : <div className="person-actions">{actions}</div>}
      {note === null ? null : (
        <p id={note.id} className="person-note">
          {note.text}
        </p>
      )}
      {saved === null ? null : <p className="person-note person-saved">{saved}</p>}
      {props.children}
    </li>
  )
}

/** Rows few people need, behind a heading; drawn only once it is opened. */
export function Collapsed({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}): ReactElement {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="collapsed"
      onToggle={(event) => {
        setOpen(event.currentTarget.open)
      }}
    >
      <summary>
        <h3>{title}</h3>
      </summary>
      {open ? children : null}
    </details>
  )
}

/** Always in the page, so that what appears in it is announced. */
export function Announcement({ said }: { readonly said: Said | null }): ReactElement {
  return (
    <p role="status" className={said?.shown === true ? 'people-said' : 'visually-hidden'}>
      {said?.text}
    </p>
  )
}

export function OwnTag({ t }: { readonly t: Translate }): ReactElement {
  return <StatusTag tone="neutral">{t('people_you')}</StatusTag>
}

/** How many there are, beside the heading; nothing for none. */
export function Count({ of }: { readonly of: readonly unknown[] }): ReactElement | null {
  return of.length === 0 ? null : <span className="role-label">{of.length}</span>
}
