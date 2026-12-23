import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'

export interface ProjectSearchProps {
  readonly t: Translate
  readonly query: string
  readonly onQuery: (query: string) => void
  /** How many projects match; null while nothing is searched for. */
  readonly found: number | null
}

const FIELD_ID = 'project-search'
const HINT_ID = 'project-search-hint'

export function ProjectSearch({ t, query, onQuery, found }: ProjectSearchProps): ReactElement {
  return (
    <div className="field project-search" role="search">
      <label htmlFor={FIELD_ID}>{t('selection_search_label')}</label>
      <div className="input-row">
        <input
          id={FIELD_ID}
          type="search"
          autoComplete="off"
          aria-describedby={HINT_ID}
          value={query}
          onChange={(event) => {
            onQuery(event.target.value)
          }}
        />
      </div>
      {/* One line for both, so that the list does not move when the first letter is typed. */}
      <div className="field-hint">
        <span id={HINT_ID} className={found === null ? undefined : 'visually-hidden'}>
          {t('selection_search_hint')}
        </span>
        <span role="status">
          {found === null
            ? null
            : found === 0
              ? t('selection_search_nothing')
              : t('selection_search_found', { n: found })}
        </span>
      </div>
    </div>
  )
}
