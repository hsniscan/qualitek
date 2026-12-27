import type { ReactElement, ReactNode } from 'react'
import type { StandingEffect } from '../api/views-client.ts'
import type { DesignSeen } from './design-state.ts'
import { rolesText, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import { comesBackTo, countedText, countText, goesFrom, nameOf } from './removal-text.ts'

export interface StandingEffectPageProps extends Words {
  readonly seen: DesignSeen
  readonly effect: StandingEffect
  /** Reads in how many records the column is filled in, after an error. */
  readonly onRead: () => void
}

const Part = ({ title, children }: { title: string; children: ReactNode }): ReactElement => (
  <section className="design-part">
    <h3>{title}</h3>
    {children}
  </section>
)

/** What taking a column away does, or bringing one back: read before it is agreed to (decision 0031). */
export function StandingEffectPage(props: StandingEffectPageProps): ReactElement {
  const { t, locale, seen, effect, onRead } = props
  const say = sayDesign(locale)
  const { column, returning } = seen
  const ends = effect.endsInstallUndo ? (
    <div className="design-note">
      <p>{say('ends_install')}</p>
    </div>
  ) : null
  if (effect.kind === 'archive') {
    // Nobody writes in a column the program works out, and nothing of it is counted.
    const isWritten = column?.page?.filled !== null
    return (
      <div className="design-effect">
        <Part title={countedText(column, locale)}>
          {isWritten ? <p>{say('archive_kept')}</p> : null}
          {column?.page === null && !column.isReading ? (
            <button type="button" className="button-secondary" onClick={onRead}>
              {say('read_again')}
            </button>
          ) : null}
        </Part>
        <Part title={say('archive_where')}>
          <p>{goesFrom(effect, locale)}</p>
        </Part>
        {isWritten ? (
          <Part title={say('archive_writing')}>
            <p>{say('archive_writing_text')}</p>
          </Part>
        ) : null}
        <Part title={say('archive_later')}>
          <p>{say('archive_later_text')}</p>
        </Part>
        {ends}
      </div>
    )
  }
  const { label, sees, hidden, skipped } = effect
  return (
    <div className="design-effect">
      <Part title={nameOf(label, locale)}>
        {returning === null ? null : <p>{countText(returning.of.filled, locale)}</p>}
        <p>{comesBackTo(effect, { t, locale })}</p>
        {skipped === 0 ? null : <p>{say('restore_skipped')}</p>}
      </Part>
      <Part title={say('restore_sees')}>
        <p>{sees.length === 0 ? say('column_sees_none') : rolesText(sees, { t, locale })}</p>
      </Part>
      {hidden.length === 0 ? null : (
        <Part title={say('restore_hidden')}>
          <p>{rolesText(hidden, { t, locale })}</p>
        </Part>
      )}
      {ends}
    </div>
  )
}
