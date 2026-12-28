import { useId, useMemo, useState, type ReactElement } from 'react'
import { plain } from '../ui/plain.ts'
import { labelText } from '../ui/show.ts'
import { optionsText, type ReadyList, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface ListsPageProps extends Words {
  readonly lists: readonly ReadyList[]
  readonly picked: string | null
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onPick: (list: string) => void
}

/** "Hangi listeden seçilsin?": the lists of the project a new column can take its options from, by name. */
export function ListsPage(props: ListsPageProps): ReactElement {
  const { t, locale, lists, picked, isQuiet, onPick } = props
  const say = sayDesign(locale)
  const own = useId()
  const [query, setQuery] = useState('')
  const all = useMemo(() => {
    const { compare } = new Intl.Collator(locale, { numeric: true })
    return lists
      .map((list) => {
        const name = labelText(list.label, locale, list.id)
        const names = [name, ...list.options.map((option) => labelText(option, locale, ''))]
        return { list, name, words: names.map((one) => plain(one, locale)) }
      })
      .toSorted((a, b) => compare(a.name, b.name))
  }, [lists, locale])
  const wanted = plain(query, locale)
  // The chosen one is always in sight: the button takes it, whatever is looked for.
  const found = all.filter(
    ({ list, words }) => list.id === picked || words.some((word) => word.includes(wanted)),
  )
  if (lists.length === 0) return <p className="design-pad">{say('lists_empty')}</p>
  return (
    <>
      <div className="design-pad lists-top">
        <p>{say('lists_text')}</p>
        <div className="input-row">
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            aria-label={say('lists_search')}
            placeholder={say('lists_search')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
          />
        </div>
      </div>
      <p role="status" className={found.length === 0 ? 'design-pad muted' : 'visually-hidden'}>
        {found.length === 0 ? say('lists_not_found') : null}
      </p>
      {found.length === 0 ? null : (
        <ul className="design-list" role="radiogroup" aria-label={say('lists_title')}>
          {found.map(({ list, name }) => (
            <li key={list.id} role="presentation">
              <label className={list.id === picked ? 'design-row is-on' : 'design-row'}>
                <input
                  type="radio"
                  name={own}
                  checked={list.id === picked}
                  aria-disabled={isQuiet}
                  onChange={() => {
                    onPick(list.id)
                  }}
                />
                <span className="design-words">
                  <span className="design-name">{name}</span>{' '}
                  <span className="design-small">{optionsText(list.options, { t, locale })}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
