import { useState, type ReactElement } from 'react'
import type { Locale } from '../../messages.ts'
import { ClockIcon } from '../../ui/icons.tsx'
import { cellsText } from './messages-cells.ts'
import { refusalText } from './refusal-text.ts'
import type { WriteStore } from './write-store.ts'
import type { WritesSeen } from './writes-seen.ts'

// Over the table, when what was typed does not go (decision 0024, section 4).

export interface WriteNotesProps {
  readonly locale: Locale
  readonly store: WriteStore
  readonly seen: WritesSeen
}

function Note({ text, children }: { text: string; children?: ReactElement }): ReactElement {
  return (
    <div role="alert" className="table-note write-note">
      <ClockIcon />
      <p>{text}</p>
      {children === undefined ? null : <span className="write-note-actions">{children}</span>}
    </div>
  )
}

const WAITS: ReadonlySet<string> = new Set(['project_archived', 'setup_pending', 'type_not_ready'])

export function WriteNotes({ locale, store, seen }: WriteNotesProps): ReactElement {
  const { halted, waiting: n, unreadable } = seen
  const [isRead, setIsRead] = useState(false)
  const button = (label: string, onClick: () => void): ReactElement => (
    <button type="button" className="button-secondary" onClick={onClick}>
      {label}
    </button>
  )
  return (
    <>
      {halted === 'left_over' ? (
        <Note text={cellsText(locale, 'left_over', { n })}>
          <>
            {button(cellsText(locale, 'save_them'), store.resume)}
            {button(cellsText(locale, 'leave_them'), store.dropAll)}
          </>
        </Note>
      ) : null}
      {halted !== null && WAITS.has(halted) ? (
        <Note
          text={cellsText(locale, 'halted_waits', {
            ...{ n, reason: refusalText(halted as never, { locale, rule: ANY }).text },
          })}
        >
          <>
            {button(cellsText(locale, 'retry'), store.resume)}
            {button(cellsText(locale, 'leave_unsaved'), store.dropAll)}
          </>
        </Note>
      ) : null}
      {unreadable > 0 && !isRead ? (
        <Note text={cellsText(locale, 'unreadable', { n: unreadable })}>
          {button(cellsText(locale, 'ok'), () => {
            setIsRead(true)
          })}
        </Note>
      ) : null}
    </>
  )
}
const ANY = { type: 'text', required: false } as const

export interface OtherSessionProps extends WriteNotesProps {
  /** Shows the page to sign in; this person goes on from here. */
  readonly onSignIn: () => void
  /** Goes on as whoever is signed in now. */
  readonly onLeave: () => void
}

/** In place of the table: who looks at it now may be somebody else, so nothing of it is shown. */
export function OtherSession({ locale, store, seen, ...on }: OtherSessionProps): ReactElement {
  const { unsaved: n } = seen
  return (
    <Note
      text={
        n === 0
          ? cellsText(locale, 'other_session')
          : cellsText(locale, 'other_session_waits', { n })
      }
    >
      <>
        <button type="button" className="button-secondary" onClick={on.onSignIn}>
          {cellsText(locale, 'sign_in_again')}
        </button>
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            store.dropAll()
            on.onLeave()
          }}
        >
          {cellsText(locale, 'leave_unsaved')}
        </button>
      </>
    </Note>
  )
}
