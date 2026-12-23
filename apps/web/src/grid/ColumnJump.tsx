import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import { labelText } from '../ui/show.ts'
import type { CellContext } from './cell-value.ts'
import { jumpList, type JumpGroup } from './jump-list.ts'
import type { GridColumn } from './types.ts'

export interface ColumnJumpProps {
  readonly context: CellContext
  readonly columns: readonly GridColumn[]
  /** The groups that are folded: a column of theirs can be chosen, and opens its group. */
  readonly folded: ReadonlySet<string>
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
  readonly onChoose: (path: string) => void
}

const pathsOf = (groups: readonly JumpGroup[]): readonly string[] =>
  groups.flatMap(({ columns }) => columns.map(({ path }) => path))

/**
 * "Sütuna git": a list one types into, for a table of ninety columns (decision 0021, section 2). The
 * focus stays in the field and the arrows move the choice, as in any list with a search.
 */
export function ColumnJump(props: ColumnJumpProps): ReactElement {
  const { context, open, onOpen } = props
  const { t } = context
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return undefined
    const onPress = (event: Event): void => {
      const { target } = event
      if (target instanceof Node && rootRef.current?.contains(target) !== true) onOpen(false)
    }
    document.addEventListener('click', onPress)
    return () => {
      document.removeEventListener('click', onPress)
    }
  }, [open, onOpen])

  const onBlur = (event: FocusEvent): void => {
    const next = event.relatedTarget
    if (next instanceof Node && rootRef.current?.contains(next) !== true) onOpen(false)
  }
  return (
    <div ref={rootRef} className="grid-jump" onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        className="button-secondary"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+G"
        onClick={() => {
          onOpen(!open)
        }}
      >
        {t('grid_jump')}
      </button>
      {open ? (
        <JumpList
          {...props}
          onLeave={() => {
            onOpen(false)
            buttonRef.current?.focus()
          }}
        />
      ) : null}
    </div>
  )
}

function JumpList(props: ColumnJumpProps & { readonly onLeave: () => void }): ReactElement {
  const { context, columns, folded, onChoose, onLeave } = props
  const { t, locale } = context
  const id = useId()
  const listId = `${id}-list`
  const optionId = (path: string): string => `${id}-${path}`
  const [search, setSearch] = useState('')
  const [at, setAt] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const groups = useMemo(() => jumpList(columns, search, locale), [columns, search, locale])
  const paths = useMemo(() => pathsOf(groups), [groups])
  const chosen = paths[Math.min(at, paths.length - 1)]

  useEffect(() => {
    const option = listRef.current?.querySelector('[aria-selected="true"]')
    // Missing where nothing is laid out.
    if (typeof option?.scrollIntoView === 'function') option.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step !== undefined) {
      event.preventDefault()
      setAt((last) =>
        Math.min(Math.max(Math.min(last, paths.length - 1) + step, 0), paths.length - 1),
      )
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (chosen !== undefined) onChoose(chosen)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onLeave()
    }
  }
  return (
    <div className="popover" role="dialog" aria-label={t('grid_jump')}>
      <div className="input-row">
        <input
          type="text"
          role="combobox"
          aria-label={t('grid_jump_label')}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={chosen === undefined ? undefined : optionId(chosen)}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('grid_jump_placeholder')}
          value={search}
          autoFocus
          onChange={(event) => {
            setSearch(event.target.value)
            setAt(0)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {paths.length === 0 ? (
        <p role="status" className="popover-note">
          {t('grid_jump_nothing')}
        </p>
      ) : null}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t('grid_jump')}
        className="popover-list"
      >
        {groups.map(({ id: group, name, columns: inside }) => (
          <div key={inside[0]?.path} role="group" aria-label={name ?? undefined}>
            {name === null ? null : (
              <p className="popover-group" aria-hidden="true">
                {name}
              </p>
            )}
            {inside.map((column) => (
              <div
                key={column.path}
                id={optionId(column.path)}
                role="option"
                aria-selected={column.path === chosen}
                className="popover-item grid-jump-item"
                // The focus stays in the field.
                onMouseDown={(event) => {
                  event.preventDefault()
                }}
                onClick={() => {
                  onChoose(column.path)
                }}
              >
                <span className="popover-item-text">
                  {/* With its upper heading: that of the list is out of sight as soon as one scrolls. */}
                  {labelText(column.name, locale, column.path)}
                  {column.summary === false && folded.has(group) ? (
                    <span className="popover-item-detail">{t('grid_jump_folded')}</span>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
