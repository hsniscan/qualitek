import { useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import type { Locale } from '../../messages.ts'
import { ClockIcon } from '../../ui/icons.tsx'
import { backToTable } from './back-to-table.ts'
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

interface NoteProps {
  readonly text: string
  readonly children?: ReactElement
  /** Where the note stands in place of the table, the focus is in it. */
  readonly ref?: RefObject<HTMLDivElement | null>
}

function Note({ text, children, ref }: NoteProps): ReactElement {
  return (
    <div
      ref={ref}
      tabIndex={ref === undefined ? undefined : -1}
      role="alert"
      className="table-note write-note"
    >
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
    <button
      type="button"
      className="button-secondary"
      onClick={() => {
        onClick()
        backToTable()
      }}
    >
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
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Taken from the table with it; whoever was elsewhere on the page stays there.
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <Note
      ref={ref}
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
