import type { ReactElement, ReactNode } from 'react'
import { sayDesign } from './messages-design.ts'
import type { ColumnSeen } from './design-state.ts'
import type { Words } from './design-text.ts'
import { keptLines } from './removal-text.ts'

export interface RemovalPartProps extends Words {
  readonly column: ColumnSeen
  /** What can be done with it in the table of everybody; null: it always stands there. */
  readonly hiding: 'hide' | 'show' | null
  /** For a moment no press is taken, or something is on its way. */
  readonly isShut: boolean
  readonly onHide: () => void
  readonly onRemove: () => void
  readonly onRead: () => void
}

/**
 * On the page of a column: hidden from the table of everybody, or gone from every screen; which of the two it is they are
 * to see side by side (decision 0031, 6b-6). In place of the second what keeps it, where it cannot be taken away.
 */
export function RemovalPart(props: RemovalPartProps): ReactElement {
  const { locale, column, hiding, isShut, onHide, onRemove } = props
  const say = sayDesign(locale)
  const isRemovable = column.page?.removal.isAllowed === true
  const way = (title: string, text: string, act: string, onAct: () => void): ReactElement => (
    <section className="design-way">
      <h4>{title}</h4>
      <p>{text}</p>
      <button type="button" className="button-secondary" aria-disabled={isShut} onClick={onAct}>
        {act}
      </button>
    </section>
  )
  return (
    <section className="design-removal">
      {hiding !== null || isRemovable ? <h3>{say('standing_title')}</h3> : null}
      {hiding === null
        ? null
        : way(
            say(hiding === 'hide' ? 'hide_title' : 'is_hidden_title'),
            say(hiding === 'hide' ? 'hide_text' : 'is_hidden_text'),
            say(hiding === 'hide' ? 'hide_all' : 'show_all'),
            onHide,
          )}
      {isRemovable ? (
        way(say('remove_title'), say('remove_text'), say('remove'), onRemove)
      ) : (
        <Kept {...props} />
      )}
    </section>
  )
}

/** Why it cannot be taken away, or that it is not known yet whether it can. */
function Kept({ t, locale, column, onRead }: RemovalPartProps): ReactNode {
  const { page, unread } = column
  const say = sayDesign(locale)
  if (page === null)
    return (
      <>
        <p>{say(unread === null ? 'remove_reading' : 'remove_unread')}</p>
        {unread === null ? null : (
          <button type="button" className="button-secondary" onClick={onRead}>
            {say('read_again')}
          </button>
        )}
      </>
    )
  const { places } = page.removal
  // Nobody here can do anything about it: only that it is so is said.
  if (places.length === 0)
    return (
      <div className="design-fact">
        <p>
          <b>{say('not_allowed')}</b>
        </p>
        <p>{say('not_allowed_text')}</p>
      </div>
    )
  const { kinds, archived } = keptLines(places, { t, locale })
  return (
    <div className="design-fact">
      <p>
        <b>{say('kept')}</b> {kinds.length === 0 ? null : say('kept_where')}
      </p>
      {kinds.length === 0 ? null : (
        <ul>
          {kinds.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {archived.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}
