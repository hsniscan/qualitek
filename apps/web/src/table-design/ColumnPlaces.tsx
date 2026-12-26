import type { ReactElement } from 'react'
import type { TableDesign } from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { placeText } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface ColumnPlacesProps {
  readonly locale: Locale
  readonly places: TableDesign['places']
  readonly columns: readonly GridColumn[]
  /** The column that was added a moment ago. */
  readonly added: string | null
}

/** The columns of the table as everybody in the project has them, from the left. */
export function ColumnPlaces({ locale, places, columns, added }: ColumnPlacesProps): ReactElement {
  return (
    <ul className="design-list" aria-label={sayDesign(locale)('columns')}>
      {places.map(({ after, label }) => {
        const text = placeText(after, columns, added, locale)
        return (
          <li key={after} className={after === added ? 'is-added' : undefined}>
            <p>{labelText(label, locale, after)}</p>
            {text === '' ? null : <p className="design-small">{text}</p>}
          </li>
        )
      })}
    </ul>
  )
}
