import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import type { GridColumn } from '../grid/types.ts'
import { ChevronRightIcon, PlusIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { ARCHIVED, LAYOUT, type DesignSeen } from './design-state.ts'
import { errorOf, isHiddenForAll, rowText } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface ColumnListProps {
  readonly context: CellContext
  readonly seen: DesignSeen
  readonly columns: readonly GridColumn[]
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onAdd: () => void
  readonly onRead: () => void
  readonly onShow: (place: string) => void
  readonly onArchived: () => void
  /** To the order of the columns. */
  readonly onLayout: () => void
}

/** The first page: the way to add a column, and every column as everybody in the project has them, from the left. */
export function ColumnList(props: ColumnListProps): ReactElement {
  const { context, seen, columns, isQuiet, onAdd, onRead, onShow, onArchived, onLayout } = props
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
  // From the left, as the table is drawn: those that always stay there first, wherever they are written.
  const isAtLeft = ({ place }: { readonly place: string }): boolean =>
    design.layout.columns.some(({ path, frozen }) => frozen === true && path === place)
  const listed = [
    ...design.columns.filter(isAtLeft),
    ...design.columns.filter((column) => !isAtLeft(column)),
  ]
  return (
    <>
      <div className="design-pad">
        {design.isOutdated ? (
          <p className="design-note">{say('outdated')}</p>
        ) : (
          <div className="design-ways">
            <button
              type="button"
              className="button-primary button-link"
              aria-disabled={isShut}
              onClick={onAdd}
            >
              <PlusIcon />
              {say('add')}
            </button>
            <button
              type="button"
              className="button-secondary"
              data-place={LAYOUT}
              aria-disabled={isShut}
              onClick={onLayout}
            >
              {say('layout_title')}
            </button>
            {design.archived === 0 ? null : (
              <button
                type="button"
                className="button-secondary"
                data-place={ARCHIVED}
                aria-disabled={isShut}
                onClick={onArchived}
              >
                {say('archived_columns')}
              </button>
            )}
          </div>
        )}
      </div>
      <ul className="design-list" aria-label={say('columns')}>
        {listed.map((column) => {
          const { place, label } = column
          const name = labelText(label, locale, place)
          const text = rowText(column, columns, added, locale)
          const isHidden = isHiddenForAll(column, design.layout)
          const words = (
            <span className="design-words">
              <span className="design-name">{name}</span>{' '}
              {text === '' && !isHidden ? null : (
                <span className="design-small">
                  {text}
                  {text === '' || !isHidden ? null : context.t('list_separator')}
                  {isHidden ? <b>{say('hidden_for_all')}</b> : null}
                </span>
              )}
            </span>
          )
          return (
            <li key={place} className={added.includes(place) ? 'is-added' : undefined}>
              {design.isOutdated ? (
                <div className="design-row">{words}</div>
              ) : (
                <button
                  type="button"
                  className="design-row"
                  data-place={place}
                  aria-disabled={isShut}
                  onClick={() => {
                    onShow(place)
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
