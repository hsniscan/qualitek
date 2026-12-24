import { useEffect, useState, type ReactElement } from 'react'
import type { CellContext } from '../cell-value.ts'
import type { MessageKey } from '../../messages.ts'
import { plain } from '../../ui/plain.ts'
import { labelText } from '../../ui/show.ts'
import type { GridColumn } from '../types.ts'
import { EMPTY_VALUE, NO, YES, type FilterValue } from './query.ts'
import type { EditorProps, NamedOption } from './types.ts'
import { useTyped } from './use-typed.ts'

// The filter by a field whose values are chosen from: an option list of the definition, or records,
// companies and people the server is asked for. Several may be ticked: any of them will do.

type ListValue = Extract<FilterValue, { readonly kind: 'list' }>
const NONE = EMPTY_VALUE.list as ListValue
const listOf = (value: FilterValue | null): ListValue => (value?.kind === 'list' ? value : NONE)

/** Up to so many options are seen without a search. */
const SEARCHED_FROM = 8

interface Shown extends NamedOption {
  readonly detail?: string
}

function Tick({
  label,
  detail,
  isOn,
  onChange,
}: {
  readonly label: string
  readonly detail?: string | undefined
  readonly isOn: boolean
  readonly onChange: () => void
}): ReactElement {
  return (
    <label className="choice-option filter-option">
      <input type="checkbox" checked={isOn} onChange={onChange} />
      <span>
        {label}
        {detail === undefined ? null : <span className="filter-detail">{detail}</span>}
      </span>
    </label>
  )
}

interface TicksProps extends Pick<EditorProps, 'context' | 'value' | 'onValue'> {
  readonly options: readonly Shown[]
}

/** Those without a value come first: they are in no list. */
function Ticks({ context: { t }, value, onValue, options }: TicksProps): ReactElement {
  const now = listOf(value)
  const { ids, empty } = now
  return (
    <div className="filter-options">
      <Tick
        label={t('filter_empty')}
        isOn={empty}
        onChange={() => {
          onValue({ ...now, empty: !empty })
        }}
      />
      {options.map(({ id, label, detail }) => (
        <Tick
          key={id}
          {...{ label, detail }}
          isOn={ids.includes(id)}
          onChange={() => {
            const next = ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]
            onValue({ ...now, ids: next })
          }}
        />
      ))}
    </div>
  )
}

function SearchRow({
  context: { t },
  text,
  onType,
}: {
  readonly context: CellContext
  readonly text: string
  readonly onType: (text: string) => void
}): ReactElement {
  return (
    <div className="input-row">
      <input
        type="search"
        aria-label={t('filter_find')}
        placeholder={t('filter_find')}
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => {
          onType(event.target.value)
        }}
      />
    </div>
  )
}

/** The options of a field that the definition itself has; of a yes or no those two. */
export function ownOptions(
  { type, list }: GridColumn,
  { t, locale, lists }: CellContext,
): readonly Shown[] | null {
  if (type === 'boolean')
    return [
      { id: YES, label: t('grid_yes') },
      { id: NO, label: t('grid_no') },
    ]
  if (type !== 'choice') return null
  return (lists[list ?? ''] ?? []).map(({ id, label, active }) => ({
    ...{ id, label: labelText(label, locale, id) },
    // Old records have it: it can still be looked for.
    ...(active === false ? { detail: t('filter_unused') } : {}),
  }))
}

export function OwnOptionTicks(
  props: EditorProps & { readonly own: readonly Shown[] },
): ReactElement {
  const { context, own } = props
  const [search, setSearch] = useState('')
  const asked = plain(search, context.locale)
  const options = own.filter(({ label }) => plain(label, context.locale).includes(asked))
  return (
    <>
      {own.length <= SEARCHED_FROM ? null : (
        <SearchRow context={context} text={search} onType={setSearch} />
      )}
      <Ticks {...props} options={options} />
    </>
  )
}

/** The words for what a list is of; it has none for a kind of record, which has a name of its own. */
type Of = 'filter_closed' | 'filter_nothing'
export const wordFor = (key: Of, { type }: GridColumn): MessageKey =>
  type === 'party' || type === 'user' ? `${key}_${type}` : key

type Found =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'ready'; readonly options: readonly NamedOption[]; readonly hasMore: boolean }

/** Asks for the options with a text in their name; an answer to an earlier text is not shown. */
function useFound(
  { field: { path }, ask, onNames }: EditorProps,
  search: string,
): { readonly found: Found; readonly retry: () => void } {
  const [answer, setAnswer] = useState<{ readonly to: string; readonly found: Found } | null>(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let isOver = false
    void ask({ field: path, search }).then((page) => {
      if (isOver) return
      if (page !== null) onNames(path, page.options)
      setAnswer({
        to: search,
        found: page === null ? { kind: 'failed' } : { kind: 'ready', ...page },
      })
    })
    return () => {
      isOver = true
    }
  }, [ask, onNames, path, search, tries])
  const retry = (): void => {
    setAnswer(null)
    setTries((n) => n + 1)
  }
  // What was found for the text before stays until the next is there: the list does not jump.
  const isShown = answer !== null && (answer.to === search || answer.found.kind === 'ready')
  return { found: isShown ? answer.found : { kind: 'loading' }, retry }
}

/** Records, companies or people: what is ticked stays in sight, whatever is looked for. */
export function FoundOptionTicks(props: EditorProps): ReactElement {
  const { context, field, value, nameOf } = props
  const { t } = context
  const [search, setSearch] = useState('')
  const { text, onType } = useTyped(search, setSearch)
  const { found, retry } = useFound(props, search.trim())
  // Those that were ticked when the box was opened, or since: they do not leave from under the pointer.
  const [ticked, setTicked] = useState(listOf(value).ids)
  const added = listOf(value).ids.filter((id) => !ticked.includes(id))
  if (added.length > 0) setTicked([...ticked, ...added])

  const options = found.kind === 'ready' ? found.options : []
  const kept = ticked
    .filter((id) => !options.some((one) => one.id === id))
    .map((id): Shown => {
      const name = nameOf(field.path, id)
      return {
        id,
        label:
          name === undefined ? t('filter_loading') : (name ?? t(wordFor('filter_closed', field))),
      }
    })
  return (
    <>
      <SearchRow context={context} text={text} onType={onType} />
      <Ticks {...props} options={[...kept, ...options]} />
      {found.kind === 'loading' ? (
        <p role="status" className="popover-note">
          {t('filter_loading')}
        </p>
      ) : null}
      {found.kind === 'failed' ? (
        <div role="alert" className="popover-note">
          <p>{t('filter_failed')}</p>
          <button type="button" className="button-quiet" onClick={retry}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      {found.kind === 'ready' && options.length === 0 ? (
        <p role="status" className="popover-note">
          {t(search.trim() === '' ? 'filter_no_options' : wordFor('filter_nothing', field))}
        </p>
      ) : null}
      {found.kind === 'ready' && found.hasMore ? (
        <p className="popover-note">{t('filter_narrow')}</p>
      ) : null}
    </>
  )
}
