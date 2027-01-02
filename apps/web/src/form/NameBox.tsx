import { foldKey } from '@qualitek/engine/records'
import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import type { CellContext } from '../grid/cell-value.ts'
import type { CellOption, CellOptions } from '../grid/write/cell-names.ts'
import { OptionLine } from '../grid/write/editors/OptionLine.tsx'
import { translator } from '../messages.ts'
import { CloseIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import type { ControlProps } from './controls.tsx'
import { FindNamesIn } from './find-names.ts'
import { formText } from './messages-form.ts'
import { entryOfNames, namesIn } from './named-entry.ts'

/** Nobody is asked while somebody is still typing, as in the table. */
const PAUSE_MS = 200

interface Found {
  /** What was asked for. */
  readonly of: string
  /** Null: it could not be read. */
  readonly options: CellOptions | null
}

/**
 * A box that names a record, a company or a person, searched as in the table (decision 0024, section 3): nothing of
 * the list is marked by itself, and what is typed in full and fits exactly one is taken when the box is left.
 * `beside`: null while that is typed and not chosen yet.
 */
export function NameBox({
  beside,
  ...props
}: ControlProps & { readonly beside: Readonly<Record<string, string>> | null }): ReactElement {
  const { locale, field, entry, readOnly, onEntry } = props
  const find = useContext(FindNamesIn)
  const { column, names, rule } = field
  const isMany = rule.many === true
  const { ids, typed } = namesIn(entry)
  const nameOf = (id: string): string => names?.get(id) ?? formText(locale, 'unnamed')
  const [isOpen, setIsOpen] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [marked, setMarked] = useState<string | null>(null)
  /** With what was chosen others see the record too: said before it is saved. */
  const [isShared, setIsShared] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const listId = useId()
  const wanted = JSON.stringify([typed.trim(), beside])
  const isOwn = found?.of === wanted
  const options = found?.options?.options ?? []
  const at = isOwn ? options.findIndex(({ id }) => id === marked) : -1
  const exact = (all: readonly CellOption[]): CellOption | null => {
    const same = all.filter(({ label }) => foldKey(label) === foldKey(typed))
    return typed.trim() !== '' && same.length === 1 ? (same[0] ?? null) : null
  }
  const choose = ({ id, label, shares }: CellOption): void => {
    names?.set(id, label)
    setIsShared(shares === true && column?.write?.shares === true)
    setMarked(null)
    if (!isMany) {
      onEntry(entryOfNames([id]))
      setIsOpen(false)
    } else onEntry(entryOfNames(ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]))
  }

  const latest = useRef({ choose, exact, beside, column, find, typed })
  useEffect(() => {
    latest.current = { choose, exact, beside, column, find, typed }
  })
  // Also once the box was left: what is typed there may be the whole name of one.
  const isAsked = (isOpen || typed.trim() !== '') && beside !== null && !readOnly
  useEffect(() => {
    if (!isAsked) return undefined
    let isOver = false
    const timer = window.setTimeout(() => {
      const now = latest.current
      if (now.find === null || now.column === undefined || now.beside === null) return
      void now.find(now.column, now.typed.trim(), now.beside).then((answer) => {
        if (isOver) return
        setFound({ of: wanted, options: answer })
        const one = latest.current.exact(answer?.options ?? [])
        if (one !== null && document.activeElement !== box.current) latest.current.choose(one)
      })
    }, PAUSE_MS)
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [isAsked, wanted])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const { key } = event
    if (event.nativeEvent.isComposing) return
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      setIsOpen(true)
      if (!isOwn) return
      setMarked(
        options[Math.min(at + (key === 'ArrowDown' ? 1 : -1), options.length - 1)]?.id ?? null,
      )
    } else if (key === 'Enter' && (isOpen || typed.trim() !== '')) {
      // It ends the search, and does not save the record.
      event.preventDefault()
      const one = options[at] ?? (isOwn ? exact(options) : null)
      if (one !== null) choose(one)
    } else if (key === 'Escape' && isOpen) {
      event.preventDefault()
      event.stopPropagation()
      setIsOpen(false)
    }
  }
  const t = translator(locale)
  const context: CellContext = { t, locale, lists: {} }
  const note = ((): string | null => {
    if (beside === null) return formText(locale, 'names_wait')
    if (!isOwn) return formText(locale, 'names_reading')
    if (found.options === null) return formText(locale, 'names_unread')
    if (options.length === 0) return formText(locale, 'names_none')
    return found.options.hasMore ? formText(locale, 'names_more') : null
  })()
  const text = typed !== '' || isMany || ids[0] === undefined ? typed : nameOf(ids[0])
  return (
    <div className="form-names">
      {isMany && ids.length > 0 ? (
        <ul className="form-chosen">
          {ids.map((id) => (
            <li key={id}>
              <span>{nameOf(id)}</span>
              <button
                type="button"
                aria-label={formText(locale, 'names_remove', { name: nameOf(id) })}
                aria-disabled={readOnly}
                onClick={() => {
                  onEntry(
                    entryOfNames(
                      ids.filter((one) => one !== id),
                      typed,
                    ),
                  )
                  box.current?.focus()
                }}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="input-row">
        <input
          ref={box}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-labelledby={props.labelledBy}
          aria-describedby={props.describedBy}
          aria-invalid={props.invalid}
          aria-required={rule.required}
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={isOpen && at >= 0 ? `${listId}-${String(at)}` : undefined}
          readOnly={readOnly}
          placeholder={
            field.emptyLabel === undefined
              ? formText(locale, isMany ? 'names_add' : 'names_search')
              : labelText(field.emptyLabel, locale, '')
          }
          value={text}
          onChange={({ target }) => {
            setMarked(null)
            setIsOpen(true)
            onEntry(entryOfNames(isMany ? ids : [], target.value))
          }}
          onClick={() => {
            if (!readOnly) setIsOpen(true)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            const one = isOwn ? exact(options) : null
            if (one !== null) choose(one)
            setIsOpen(false)
            props.onLeave()
          }}
        />
      </div>
      {isShared && ids.length > 0 ? (
        <p role="status" className="form-mark">
          {formText(locale, 'names_shared')}
        </p>
      ) : null}
      {isOpen && !readOnly ? (
        // A press on it leaves the keyboard in the box.
        <div
          className="cell-list form-names-list"
          onMouseDown={(event) => {
            event.preventDefault()
          }}
        >
          <ul
            id={listId}
            role="listbox"
            aria-label={labelText(field.label, locale, field.path)}
            aria-multiselectable={isMany}
            aria-busy={!isOwn}
          >
            {options.map((option, index) => (
              <li
                key={option.id}
                id={`${listId}-${String(index)}`}
                role="option"
                aria-selected={ids.includes(option.id)}
                className={index === at ? 'is-marked' : undefined}
                onClick={() => {
                  // Of the text before: another one may come to lie there.
                  if (isOwn) choose(option)
                }}
              >
                <OptionLine {...{ context, option }} describe={found?.options?.describe} />
              </li>
            ))}
          </ul>
          {note === null ? null : (
            <p role="status" className="cell-list-none">
              {note}
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
