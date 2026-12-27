import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import { labelText } from '../ui/show.ts'
import type { DesignSeen } from './design-state.ts'
import { errorOf, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import { archivedText, takenText } from './removal-text.ts'

export interface ArchivedListProps extends Words {
  readonly timeZone: string
  readonly seen: DesignSeen
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onRead: () => void
  readonly onBringBack: (field: string) => void
}

/** "Kaldırılmış sütunlar": what was taken away from these records, the last one first, and the way back for each. */
export function ArchivedList(props: ArchivedListProps): ReactElement {
  const { t, locale, timeZone, seen, isQuiet, onRead, onBringBack } = props
  const { archive, work } = seen
  const say = sayDesign(locale)
  const unread = archive?.unread ?? null
  if (unread !== null)
    return (
      <div className="design-pad">
        <AlertBox lines={[say('archived_unread'), errorOf(unread, { t, locale })]} />
        <button type="button" className="button-secondary" onClick={onRead}>
          {say('read_again')}
        </button>
      </div>
    )
  const list = archive?.list ?? null
  if (list === null)
    return (
      <p role="status" className="design-pad muted">
        {say('remove_reading')}
      </p>
    )
  const { columns } = list
  if (columns.length === 0) return <p className="design-pad muted">{say('archived_none')}</p>
  return (
    <>
      <ul className="design-list is-archived" aria-label={say('archived_columns')}>
        {columns.map((column) => {
          const { field, label } = column
          const name = labelText(label, locale, field)
          return (
            <li key={field} className="design-row">
              <span className="design-words">
                <span className="design-name">{name}</span>{' '}
                <span className="design-small">{archivedText(column, locale)}</span>{' '}
                <span className="design-small">{takenText(column, locale, timeZone)}</span>
              </span>
              <button
                type="button"
                className="button-secondary"
                data-place={field}
                aria-label={say('bring_back_name', { name })}
                aria-disabled={isQuiet || work !== null}
                onClick={() => {
                  onBringBack(field)
                }}
              >
                {say('bring_back')}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="design-pad field-hint">
        <p>{say('archived_hint')}</p>
        {columns.some(({ filled }) => filled === null) ? (
          <p>{say('archived_hint_computed')}</p>
        ) : null}
      </div>
    </>
  )
}
