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
import { NamesIn, type Beside } from './find-names.ts'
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
 * the list is marked by itself, and whom a text typed in full means is asked when the box is left (use-record-form.ts).
 * `beside`: null while that is typed and not chosen yet.
 */
export function NameBox({
  beside,
  isSeveral,
  onWhole,
  ...props
}: ControlProps & {
  readonly beside: Beside | null
  /** More than one are called as it is typed: whoever comes back to the box is shown them. */
  readonly isSeveral: boolean
  /** Enter on what is typed; says whether somebody was meant. */
  readonly onWhole: () => Promise<boolean>
}): ReactElement {
  const { locale, field, entry, readOnly, onEntry } = props
  const find = useContext(NamesIn)?.find ?? null
  const { column, names, rule } = field
  const isMany = rule.many === true
  const { ids, typed } = namesIn(entry)
  const nameOf = (id: string): string => names?.get(id) ?? formText(locale, 'unnamed')
  const [isOpen, setIsOpen] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [marked, setMarked] = useState<string | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const listId = useId()
  const wanted = JSON.stringify([typed.trim(), beside])
  const isOwn = found?.of === wanted
  const options = found?.options?.options ?? []
  const at = isOwn ? options.findIndex(({ id }) => id === marked) : -1
  const choose = ({ id, label }: CellOption): void => {
    names?.set(id, label)
    setMarked(null)
    if (!isMany) {
      onEntry(entryOfNames([id]))
      setIsOpen(false)
    } else if (!ids.includes(id)) onEntry(entryOfNames([...ids, id]))
    // Whoever types a number wants it there; only a press on the list as it is takes one out.
    else onEntry(entryOfNames(typed.trim() === '' ? ids.filter((one) => one !== id) : ids))
  }

  const latest = useRef({ beside, column, find, typed })
  useEffect(() => {
    latest.current = { beside, column, find, typed }
  })
  const isAsked = isOpen && beside !== null && !readOnly
  useEffect(() => {
    if (!isAsked) return undefined
    let isOver = false
    const timer = window.setTimeout(() => {
      const now = latest.current
      if (now.find === null || now.column === undefined || now.beside === null) return
      void now.find(now.column, now.typed.trim(), now.beside).then((answer) => {
        if (!isOver) setFound({ of: wanted, options: answer })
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
      const one = options[at]
      if (one !== undefined) choose(one)
      else if (typed.trim() !== '' && !event.repeat)
        void onWhole().then((isFound) => {
          if (isFound && !isMany) setIsOpen(false)
        })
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
          onFocus={() => {
            if (isSeveral && !readOnly) setIsOpen(true)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setIsOpen(false)
            props.onLeave()
          }}
        />
      </div>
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
