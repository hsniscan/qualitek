import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { ChevronDownIcon, CloseIcon } from '../../ui/icons.tsx'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { endsLook, type EndsLook, type FilterRow } from './ends-look.ts'
import { FilterEditor } from './FilterEditor.tsx'
import { FilterPanel } from './FilterPanel.tsx'
import {
  buttonWidth,
  fittingFilters,
  leastWidth,
  rowLook,
  searchLeast,
  type RowButton,
} from './fitting.ts'
import { Popup } from './Popup.tsx'
import { isNarrowed, withFilter, type FilterValue, type TableQuery } from './query.ts'
import { SavedChoices, type SavedOption } from './SavedChoices.tsx'
import { SearchBox } from './SearchBox.tsx'
import { filterText } from './summary.ts'
import type { AskOptions, EditorProps } from './types.ts'
import { useBarRoom } from './use-bar-room.ts'
import { useOptionNames } from './use-names.ts'
import { useSmallScreen } from './use-small-screen.ts'

export interface FilterBarProps {
  readonly context: CellContext
  /** Those the table offers a filter for, in its order. */
  readonly fields: readonly GridColumn[]
  readonly saved: readonly SavedOption[]
  readonly query: TableQuery
  readonly onQuery: (query: TableQuery) => void
  readonly ask: AskOptions
  /** Whether the records have a number to look for. */
  readonly hasSearch: boolean
  /** Takes the search and the filters away. */
  readonly onClear: () => void
  /** How often that was done. */
  readonly clearings: number
}

interface OneFilter {
  readonly editor: EditorProps
  readonly name: string
  /** What it is set to; null: nothing. */
  readonly said: string | null
}

/** What the row and the panel of a small screen both draw. */
export interface FilterBarParts {
  readonly context: CellContext
  readonly saved: readonly (SavedOption & { readonly text: string })[]
  readonly savedId: string | null
  readonly onSaved: (id: string | null) => void
  readonly filters: readonly OneFilter[]
  readonly isNarrowed: boolean
  readonly onClear: () => void
}

/** The width of the search box with the space after it (grid-filters.css). */
const SEARCH_WIDTH = 224
const CLEAR_WIDTH = 170

/** An order is no filter: it stays. */
export const cleared = ({ sort }: TableQuery): TableQuery => ({
  ...{ search: '', saved: null, filters: {}, sort },
})

function useParts(props: FilterBarProps): FilterBarParts {
  const { context, fields, saved, query, onQuery, ask, onClear, clearings } = props
  const { locale } = context
  const { nameOf, onNames } = useOptionNames(context, fields, query, ask)
  return {
    context,
    saved: saved.map((one) => ({ ...one, text: labelText(one.label, locale, one.id) })),
    savedId: query.saved,
    onSaved: (id) => {
      onQuery({ ...query, saved: id })
    },
    filters: fields.map((field) => {
      const value = query.filters[field.path] ?? null
      const onValue = (next: FilterValue | null): void => {
        onQuery(withFilter(query, field.path, next))
      }
      return {
        editor: { context, field, value, onValue, clearings, ask, nameOf, onNames },
        name: labelText(field.name, locale, field.path),
        said: value === null ? null : filterText(field, value, context, nameOf),
      }
    }),
    isNarrowed: isNarrowed(query),
    onClear,
  }
}

/** The search, the ready filters and those by a field, over the table (decision 0021, section 3). */
export function FilterBar(props: FilterBarProps): ReactElement {
  const { context, query, onQuery, hasSearch, clearings } = props
  const parts = useParts(props)
  const isSmall = useSmallScreen()
  const search = hasSearch ? (
    <SearchBox
      clearings={clearings}
      t={context.t}
      value={query.search}
      onSearch={(text) => {
        onQuery({ ...query, search: text })
      }}
    />
  ) : null
  return isSmall ? (
    <SmallBar parts={parts} query={query} search={search} />
  ) : (
    <WideBar parts={parts} search={search} />
  )
}

function SmallBar({
  parts,
  query,
  search,
}: {
  readonly parts: FilterBarParts
  readonly query: TableQuery
  readonly search: ReactElement | null
}): ReactElement {
  const [isOpen, setIsOpen] = useState(false)
  const { t } = parts.context
  const n = Object.keys(query.filters).length + (query.saved === null ? 0 : 1)
  const hasAny = parts.saved.length + parts.filters.length > 0
  return (
    <div className="grid-filters is-small">
      {search}
      {hasAny ? (
        <button
          type="button"
          className={n === 0 ? 'button-secondary' : 'button-secondary filter-set'}
          aria-haspopup="dialog"
          onClick={() => {
            setIsOpen(true)
          }}
        >
          {n === 0 ? t('filter_all') : t('filter_all_count', { n })}
        </button>
      ) : null}
      {isOpen ? (
        <FilterPanel
          parts={parts}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

/** The boxes that are no field of the table; a path has no space in it. */
const SAVED = ' saved'
const MORE = ' more'

function WideBar({
  parts,
  search,
}: {
  readonly parts: FilterBarParts
  readonly search: ReactElement | null
}): ReactElement {
  const { context, saved, savedId, onSaved, filters, isNarrowed: hasFilters, onClear } = parts
  const { t } = context
  const searchWidth = searchLeast(t('filter_search'))
  const rowRef = useRef<HTMLDivElement>(null)
  const { bar, ...ends } = useBarRoom(rowRef)
  /** One box at a time; a filter stands in the row while its box is open, also when it is empty. */
  const [open, setOpen] = useState<string | null>(null)
  const toggle = useCallback(
    (id: string) =>
      (isOpen: boolean): void => {
        setOpen((last) => (isOpen ? id : last === id ? null : last))
      },
    [],
  )
  // A filter that was opened from behind the others and set to nothing goes back there: so does the focus.
  const moreRef = useRef(false)
  useEffect(() => {
    if (open !== null) {
      moreRef.current = true
      return
    }
    if (!moreRef.current) return
    moreRef.current = false
    if (document.activeElement !== document.body) return
    rowRef.current?.querySelector<HTMLElement>('.filter-more')?.focus()
  }, [open])

  const chosen = saved.find(({ id }) => id === savedId)
  const savedText = chosen?.text ?? t('filter_saved')
  const textOf = ({ name, said }: OneFilter): string =>
    said === null ? name : t('filter_set', { name, value: said })
  /** A name keeps its width; what a filter is set to gives way, but not the name before it. */
  const leastOf = (one: OneFilter, look?: 'tightest'): number =>
    one.said === null
      ? buttonWidth(one.name)
      : leastWidth(t('filter_set', { name: one.name, value: '' }), textOf(one), look)
  const named = (text: string): RowButton => ({ text, least: buttonWidth(text) })
  const rowOf = (
    { width, least }: Pick<EndsLook, 'width' | 'least'>,
    hasSearch: boolean,
    opened: string | null = open,
  ): FilterRow => {
    const fixed = (hasSearch ? SEARCH_WIDTH : 0) + (hasFilters ? CLEAR_WIDTH : 0)
    const room = { width, taken: fixed + (saved.length === 0 ? 0 : buttonWidth(savedText) + 8) }
    const fitting = (openPath: string | null): readonly number[] =>
      fittingFilters(
        filters.map((one) => ({
          text: textOf(one),
          stays: one.said !== null || openPath === one.editor.field.path,
        })),
        room,
      )
    const inRow = fitting(opened)
    const buttons = [
      ...(saved.length === 0 ? [] : [named(savedText)]),
      ...filters.flatMap((one, at) =>
        inRow.includes(at)
          ? [{ text: textOf(one), least: leastOf(one), tightest: leastOf(one, 'tightest') }]
          : [],
      ),
      ...(inRow.length === filters.length ? [] : [named(t('filter_more'))]),
    ]
    // Asked without the open one: the rows do not change under a box that opens.
    const hasNone = filters.length > 0 && fitting(null).length === 0
    const look = rowLook(
      { search: hasSearch ? searchWidth : 0, buttons, hasNone, canClear: hasFilters },
      { width: least, taken: fixed },
    )
    return { inRow, look }
  }
  const hasSearch = search !== null
  // Asked without the open one: nothing at the end of the bar changes with it.
  const beside = endsLook(ends, (asked) => rowOf(asked, hasSearch, null), searchWidth)
  const one = rowOf(beside, hasSearch)
  const isSplit = one.look === 'wrapped'
  const { inRow, look: row } = isSplit ? rowOf({ width: bar, least: bar }, false) : one
  const others = filters.filter((_, at) => !inRow.includes(at))
  const look = (isSet: boolean): string =>
    ['button-secondary', 'filter-button', ...(isSet ? ['filter-set'] : [])].join(' ')
  const toggles = useMemo(() => ({ saved: toggle(SAVED), more: toggle(MORE) }), [toggle])
  return (
    <div
      ref={rowRef}
      className={[
        ...['grid-filters', `is-${row === 'tightest' ? 'tight' : row}`],
        ...(isSplit ? ['is-split'] : []),
        ...(beside.icons > 0 ? ['has-short-ends'] : []),
        ...(beside.icons > 1 ? ['has-shorter-ends'] : []),
        ...(beside.icons > 2 ? ['has-shortest-ends'] : []),
        ...(beside.isClose === true ? ['has-close-ends'] : []),
      ].join(' ')}
    >
      {search}
      <div className="filter-row">
        {saved.length === 0 ? null : (
          <Popup
            buttonClass={look(chosen !== undefined)}
            button={
              <>
                <span className="filter-button-text" title={savedText}>
                  {savedText}
                </span>
                <ChevronDownIcon />
              </>
            }
            name={t('filter_saved')}
            open={open === SAVED}
            onOpen={toggles.saved}
          >
            <SavedChoices context={context} saved={saved} chosen={savedId} onChoose={onSaved} />
          </Popup>
        )}
        {inRow.map((at) => {
          const one = filters[at]
          if (one === undefined) return null
          const { path } = one.editor.field
          return (
            <FieldPopup
              key={path}
              filter={one}
              look={look(one.said !== null)}
              text={textOf(one)}
              least={leastOf(one, row === 'tightest' ? row : undefined)}
              open={open === path}
              onOpen={toggle(path)}
            />
          )
        })}
        {others.length === 0 ? null : (
          <Popup
            buttonClass="button-secondary filter-button filter-more"
            button={
              <>
                <span className="filter-button-text" title={t('filter_more')}>
                  {t('filter_more')}
                </span>
                <ChevronDownIcon />
              </>
            }
            name={t('filter_more')}
            open={open === MORE}
            onOpen={toggles.more}
          >
            <div className="filter-options">
              {others.map(({ name, editor }) => (
                <button
                  key={editor.field.path}
                  type="button"
                  className="popover-item filter-other"
                  onClick={() => {
                    setOpen(editor.field.path)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </Popup>
        )}
        {hasFilters ? (
          <button
            type="button"
            className="button-quiet filter-clear"
            aria-label={t('filter_clear')}
            title={t('filter_clear')}
            onClick={() => {
              // The button goes; the first thing of the row is where one goes on: the search, if there is one.
              rowRef.current?.querySelector<HTMLElement>('input, button')?.focus()
              onClear()
            }}
          >
            {row === 'tightest' ? (
              <CloseIcon />
            ) : (
              t(row === 'whole' ? 'filter_clear' : 'filter_clear_one')
            )}
          </button>
        ) : null}
      </div>
    </div>
  )
}

function FieldPopup({
  filter: { editor, name, said },
  look,
  text,
  least,
  open,
  onOpen,
}: {
  readonly filter: OneFilter
  readonly look: string
  readonly text: string
  readonly least: number
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
}): ReactElement {
  const { t } = editor.context
  const [times, setTimes] = useState(0)
  return (
    <Popup
      buttonClass={look}
      least={said === null ? undefined : least}
      button={
        <>
          <span className="filter-button-text" title={text}>
            {text}
          </span>
          <ChevronDownIcon />
        </>
      }
      name={name}
      open={open}
      onOpen={onOpen}
    >
      <FilterEditor {...editor} clearings={editor.clearings + times} />
      {said === null ? null : (
        <button
          type="button"
          className="button-quiet filter-clear-one"
          onClick={(event) => {
            // This button goes with what it takes away.
            event.currentTarget.closest('.filter-box')?.querySelector('input')?.focus()
            editor.onValue(null)
            setTimes((n) => n + 1)
          }}
        >
          {t('filter_clear_one')}
        </button>
      )}
    </Popup>
  )
}
