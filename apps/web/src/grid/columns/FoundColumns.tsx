import type { ReactElement } from 'react'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { withShown, type Arrangement } from './arrangement.ts'
import { ColumnName, ShownBox, walk, whereabouts } from './column-row.tsx'

export interface FoundColumnsProps {
  readonly context: CellContext
  /** All of the table, in the order of the definition. */
  readonly columns: readonly GridColumn[]
  readonly found: readonly GridColumn[]
  /** Where Enter in the search leads. */
  readonly next: GridColumn | undefined
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  readonly folded: ReadonlySet<string>
  readonly onChoose: (path: string) => void
}

/**
 * What a search finds: column by column, each with its upper heading, for the same name stands under many.
 * They are not moved from here: the neighbours a column would pass are not in the list.
 */
export function FoundColumns(props: FoundColumnsProps): ReactElement {
  const { context, columns, found, next, arrangement, onArrange, folded, onChoose } = props
  const { t, locale } = context
  const hidden = new Set(arrangement.hidden)
  return (
    <ul className="columns-list" aria-label={t('columns')} onKeyDown={walk}>
      {found.map((column) => {
        const { path, frozen } = column
        const name = labelText(column.name, locale, path)
        const isHidden = frozen !== true && hidden.has(path)
        return (
          <li key={path} className={column === next ? 'columns-row is-next' : 'columns-row'}>
            {frozen === true ? (
              <span className="columns-box" />
            ) : (
              <ShownBox
                name={name}
                state={!isHidden}
                onChange={(isShown) => {
                  onArrange(withShown(columns, arrangement, [column], isShown))
                }}
              />
            )}
            <ColumnName
              {...{ t, name, onChoose }}
              label={name}
              path={isHidden ? null : path}
              detail={whereabouts(t, column, hidden, folded)}
            />
            {column === next ? (
              <span className="columns-enter" aria-hidden="true">
                {t('columns_enter')}
              </span>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
