import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import type { FieldOptions } from '../../api/records-client.ts'
import type { CellContext } from '../../grid/cell-value.ts'
import { OptionLine } from '../../grid/write/editors/OptionLine.tsx'
import { cellsText } from '../../grid/write/messages-cells.ts'
import { bindText } from './messages-bind.ts'

/** Nobody is asked while somebody is still typing, as in a cell. */
const PAUSE_MS = 200

export interface RecordSearchProps {
  readonly context: CellContext
  /** Null: it could not be read. It must keep its identity. */
  readonly ask: (search: string) => Promise<FieldOptions | null>
  readonly onChoose: (id: string) => void
}

/** Any record the cells can be linked to, by what is typed. */
export function RecordSearch({ context, ask, onChoose }: RecordSearchProps): ReactElement {
  const { locale } = context
  const id = useId()
  const box = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [read, setRead] = useState<{
    readonly of: string
    readonly found: FieldOptions | null
  } | null>(null)
  useEffect(() => {
    box.current?.focus()
  }, [])
  useEffect(() => {
    let isOver = false
    const timer = window.setTimeout(() => {
      void ask(search.trim()).then((found) => {
        if (!isOver) setRead({ of: search, found })
      })
    }, PAUSE_MS)
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [ask, search])
  // That of the text before is another list: nothing is chosen from it.
  const own = read?.of === search ? read : null
  const options = own?.found?.options ?? []
  const said =
    own === null
      ? cellsText(locale, 'list_reading')
      : own.found === null
        ? bindText(locale, 'unread')
        : options.length === 0
          ? cellsText(locale, 'list_empty')
          : own.found.hasMore
            ? cellsText(locale, 'list_more')
            : ''
  return (
    <div className="bind-search">
      <div className="field">
        <label htmlFor={id}>{bindText(locale, 'search')}</label>
        <input
          ref={box}
          id={id}
          type="search"
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value)
          }}
        />
      </div>
      <ul>
        {options.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              className="bind-found"
              onClick={() => {
                onChoose(option.id)
              }}
            >
              <OptionLine {...{ context, option }} describe={own?.found?.describe} />
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="texts-help">
        {said}
      </p>
    </div>
  )
}
