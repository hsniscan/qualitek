import type { ReactElement } from 'react'
import { sayDesign } from './messages-design.ts'
import type { ColumnSeen } from './design-state.ts'
import type { Words } from './design-text.ts'
import { keptLines } from './removal-text.ts'

export interface RemovalPartProps extends Words {
  readonly column: ColumnSeen
  /** For a moment no press is taken, or something is on its way. */
  readonly isShut: boolean
  readonly onRemove: () => void
  readonly onRead: () => void
}

/** On the page of a column: the way to take it away, or what keeps it (decision 0031, "6b-2'nin tarifi"). */
export function RemovalPart(props: RemovalPartProps): ReactElement {
  const { t, locale, column, isShut, onRemove, onRead } = props
  const { page, unread } = column
  const say = sayDesign(locale)
  if (page === null)
    return (
      <section className="design-removal">
        <p>{say(unread === null ? 'remove_reading' : 'remove_unread')}</p>
        {unread === null ? null : (
          <button type="button" className="button-secondary" onClick={onRead}>
            {say('read_again')}
          </button>
        )}
      </section>
    )
  const { isAllowed, places } = page.removal
  if (isAllowed)
    return (
      <section className="design-removal">
        <h3>{say('remove_title')}</h3>
        <p className="muted">{say('remove_text')}</p>
        <button
          type="button"
          className="button-secondary"
          aria-disabled={isShut}
          onClick={onRemove}
        >
          {say('remove')}
        </button>
      </section>
    )
  // Nobody here can do anything about it: only that it is so is said.
  if (places.length === 0)
    return (
      <section className="design-removal">
        <div className="design-fact">
          <p>
            <b>{say('not_allowed')}</b>
          </p>
          <p>{say('not_allowed_text')}</p>
        </div>
      </section>
    )
  const { kinds, archived } = keptLines(places, { t, locale })
  return (
    <section className="design-removal">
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
      <p className="field-hint">{say('kept_hide')}</p>
    </section>
  )
}
