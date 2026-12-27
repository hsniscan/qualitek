import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import type { GridColumn } from '../grid/types.ts'
import { ChevronRightIcon, PlusIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import type { DesignSeen } from './design-state.ts'
import { errorOf, rowText } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface ColumnListProps {
  readonly context: CellContext
  readonly seen: DesignSeen
  readonly columns: readonly GridColumn[]
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onAdd: () => void
  readonly onRead: () => void
  /** `name`: as it is read there. */
  readonly onShow: (place: string, name: string) => void
}

/** The first page: the way to add a column, and every column as everybody in the project has them, from the left. */
export function ColumnList(props: ColumnListProps): ReactElement {
  const { context, seen, columns, isQuiet, onAdd, onRead, onShow } = props
  const { design, unread, added, work } = seen
  const { locale } = context
  const say = sayDesign(locale)
  if (unread !== null)
    return (
      <div className="design-pad">
        <AlertBox lines={[say('unread'), errorOf(unread, context)]} />
        <button type="button" className="button-secondary" onClick={onRead}>
          {say('read_again')}
        </button>
      </div>
    )
  if (design === null)
    return (
      <p role="status" className="design-pad muted">
        {say('reading')}
      </p>
    )
  const isShut = isQuiet || work !== null
  return (
    <>
      <div className="design-pad">
        {design.isOutdated ? (
          <p className="design-note">{say('outdated')}</p>
        ) : (
          <button
            type="button"
            className="button-primary button-link"
            aria-disabled={isShut}
            onClick={onAdd}
          >
            <PlusIcon />
            {say('add')}
          </button>
        )}
      </div>
      <ul className="design-list" aria-label={say('columns')}>
        {design.columns.map((column) => {
          const { place, label } = column
          const name = labelText(label, locale, place)
          const text = rowText(column, columns, added, locale)
          const words = (
            <span className="design-words">
              <span className="design-name">{name}</span>{' '}
              {text === '' ? null : <span className="design-small">{text}</span>}
            </span>
          )
          return (
            <li key={place} className={place === added ? 'is-added' : undefined}>
              {design.isOutdated ? (
                <div className="design-row">{words}</div>
              ) : (
                <button
                  type="button"
                  className="design-row"
                  data-place={place}
                  aria-disabled={isShut}
                  onClick={() => {
                    onShow(place, name)
                  }}
                >
                  {words}
                  <ChevronRightIcon />
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
