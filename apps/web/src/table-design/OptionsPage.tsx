import { useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { ColumnOptions } from '../api/views-client.ts'
import { idList } from '../people/parts.tsx'
import { labelText } from '../ui/show.ts'
import type { Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import { isBlank, linesOf, withLines } from './option-draft.ts'
import { isOpenIn, turned, withName, type ListOption, type OptionsDraft } from './options-draft.ts'
import { Bold } from './OptionsPart.tsx'
import { nameOf as nameIn, usedLines } from './removal-text.ts'
import { ROW } from './use-row-drag.ts'

export interface OptionsPageProps extends Words {
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly options: ColumnOptions
  readonly draft: OptionsDraft
  /** `option`: the row it is said of; null: all of them. */
  readonly wrong: { readonly option: string | null; readonly text: string } | null
  readonly isBusy: boolean
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onWrite: (change: (draft: OptionsDraft) => OptionsDraft) => void
  readonly onNext: () => void
}

/** The row that has moved up under a finger that has just turned one off does not go by the same double press. */
const AGAIN_MS = 400

/** "Seçenekleri düzenle": the options of a list, in every table that uses it (decision 0031, 6b-4). */
export function OptionsPage(props: OptionsPageProps): ReactElement {
  const { t, locale, id: formId, options, draft, wrong, isBusy, isQuiet, onWrite, onNext } = props
  const { onlyNames, items, tables, ruleTables, limit } = options
  const say = sayDesign(locale)
  const own = useId()
  const part = (name: string): string => `${own}-${name}`
  const formRef = useRef<HTMLFormElement>(null)
  /** What takes the focus once the rows are drawn anew. */
  const next = useRef<{ readonly id: string | null; readonly what: string } | null>(null)
  const turnedAt = useRef(Number.NEGATIVE_INFINITY)
  /** Read out: whoever sees the rows sees where it went. */
  const [told, setTold] = useState('')
  /** Several lines were pasted into its name, and one is there. */
  const [cut, setCut] = useState<string | null>(null)
  useLayoutEffect(() => {
    const to = next.current
    next.current = null
    if (to === null) return
    const rows = [...(formRef.current?.querySelectorAll(`[${ROW}]`) ?? [])]
    const row = rows.find((one) => one.getAttribute(ROW) === to.id)
    const add = formRef.current?.querySelector<HTMLElement>('.option-add')
    ;(row?.querySelector<HTMLElement>(to.what) ?? add)?.focus()
  }, [draft])

  const nameOf = (option: ListOption): string => labelText(option.label, locale, option.id)
  const shut = isBusy || isQuiet
  const [open, closed] = [true, false].map((is) =>
    items.filter((item) => isOpenIn(draft, item) === is),
  ) as [ListOption[], ListOption[]]

  const add = (): void => {
    if (isBusy || onlyNames) return
    // One that nobody has written in yet is the new one.
    const blank = draft.added.find(isBlank)
    const id = blank?.id ?? crypto.randomUUID()
    next.current = { id, what: 'input' }
    onWrite((now) => ({
      ...now,
      added: [...now.added.filter((one) => one.id !== id), { id, name: '' }],
    }))
  }
  const once = (when: number): boolean => {
    if (shut || when - turnedAt.current < AGAIN_MS) return false
    turnedAt.current = when
    return true
  }
  const turn = (item: ListOption, when: number): void => {
    if (!once(when)) return
    const wasOpen = isOpenIn(draft, item)
    next.current = { id: item.id, what: 'button' }
    setTold(say(wasOpen ? 'options_told_closed' : 'options_told_opened', { name: nameOf(item) }))
    onWrite((now) => turned(now, item))
  }
  const takeOut = (id: string, when: number): void => {
    if (!once(when)) return
    const at = draft.added.findIndex((one) => one.id === id)
    const left = draft.added.toSpliced(at, 1)
    next.current = { id: (left[at] ?? left.at(-1))?.id ?? null, what: 'button' }
    onWrite((now) => ({ ...now, added: now.added.filter((one) => one.id !== id) }))
  }

  const row = (
    id: string,
    label: string,
    value: string,
    onName: (name: string) => void,
    /** Null: it is the name of one option, and only the first of several lines goes in it. */
    onLines: ((lines: readonly string[]) => void) | null,
    button: ReactNode,
    more: { readonly id: string; readonly text: ReactNode } | null,
  ): ReactElement => {
    const isWrong = wrong?.option === id
    return (
      <li key={id} {...{ [ROW]: id }} className="option-row">
        <div className="option-line">
          <div className="input-row">
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              readOnly={isBusy}
              aria-label={label}
              aria-invalid={isWrong}
              aria-describedby={idList(isWrong ? part('wrong') : null, more?.id ?? null)}
              value={value}
              onChange={(event) => {
                setCut(null)
                onName(event.target.value)
              }}
              onPaste={(event) => {
                // In one box several lines would run together.
                const lines = linesOf(event.clipboardData.getData('text/plain'))
                const [first] = lines
                if (isBusy || first === undefined || lines.length < 2) return
                event.preventDefault()
                if (onLines !== null) {
                  onLines(lines)
                  return
                }
                setCut(id)
                const { selectionStart, selectionEnd } = event.currentTarget
                const [from, to] = [selectionStart ?? value.length, selectionEnd ?? value.length]
                onName(value.slice(0, from) + first + value.slice(to))
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || onlyNames) return
                // Another option, and not the summary; the end of a word that is still composed is neither.
                event.preventDefault()
                if (!event.nativeEvent.isComposing) add()
              }}
            />
          </div>
          {button}
        </div>
        {isWrong ? (
          <p id={part('wrong')} role="alert" className="field-error">
            {wrong.text}
          </p>
        ) : null}
        {cut === id ? (
          <p role="status" className="field-hint">
            {say('options_first_line')}
          </p>
        ) : null}
        {more?.text}
      </li>
    )
  }
  const openRow = (item: ListOption): ReactElement => {
    const { id, keptBy } = item
    const name = nameOf(item)
    // One that is off by now can be left off.
    const isKept = !onlyNames && item.isOpen && keptBy.length > 0
    const why = part(`kept-${id}`)
    return row(
      id,
      say('options_name', { name }),
      draft.names[id] ?? name,
      (typed) => {
        onWrite((now) => withName(now, item, typed, nameOf))
      },
      null,
      onlyNames ? null : (
        <button
          type="button"
          className="button-quiet option-turn"
          aria-label={say('options_close_name', { name })}
          // Not `disabled`: it can be reached with the keyboard, so that the reason is heard.
          aria-disabled={isKept || shut}
          aria-describedby={isKept ? why : undefined}
          onClick={(event) => {
            if (!isKept) turn(item, event.timeStamp)
          }}
        >
          {say('options_close')}
        </button>
      ),
      isKept
        ? {
            id: why,
            text: (
              <div id={why} className="option-kept field-hint">
                <p>{say('options_kept')}</p>
                <ul>
                  {usedLines(keptBy, { t, locale }).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ),
          }
        : null,
    )
  }
  const rules =
    ruleTables.length === 0
      ? null
      : say('options_rules', {
          tables: ruleTables.map(({ label }) => nameIn(label, locale)).join('”, “'),
        })

  return (
    <form
      ref={formRef}
      id={formId}
      className="design-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onNext()
      }}
    >
      {tables.length < 2 ? null : (
        <div className="design-fact">
          <p>
            <Bold
              text={say('options_tables', {
                n: String(tables.length),
                tables: tables.map((label) => nameIn(label, locale)).join(t('list_separator')),
              })}
            />
          </p>
        </div>
      )}
      <p role="status" className="visually-hidden">
        {told}
      </p>
      <div className="field" role="group" aria-labelledby={part('title')}>
        <span id={part('title')} className="design-title">
          {say('options')}
        </span>
        {onlyNames ? <p className="field-hint">{say('options_only_names')}</p> : null}
        <ul className="option-list options-edit">
          {open.map(openRow)}
          {draft.added.map(({ id, name }, at) => {
            const n = say('options_new', { n: String(at + 1) })
            return row(
              id,
              n,
              name,
              (typed) => {
                onWrite((now) => ({
                  ...now,
                  added: now.added.map((one) => (one.id === id ? { id, name: typed } : one)),
                }))
              },
              (lines) => {
                onWrite((now) => ({ ...now, added: withLines(now.added, id, lines, limit) }))
              },
              <button
                type="button"
                className="button-quiet option-turn"
                aria-label={say('option_remove_name', {
                  name: name.trim() === '' ? n : name.trim(),
                })}
                aria-disabled={shut}
                onClick={(event) => {
                  takeOut(id, event.timeStamp)
                }}
              >
                {say('option_remove')}
              </button>,
              rules === null
                ? null
                : {
                    id: part(`rules-${id}`),
                    text: (
                      <p id={part(`rules-${id}`)} className="field-hint">
                        {rules}
                      </p>
                    ),
                  },
            )
          })}
        </ul>
        {/* Under the list, where the focus goes: over a long one nobody would see it. */}
        {wrong !== null && wrong.option === null ? (
          <p role="alert" tabIndex={-1} className="field-error options-wrong">
            {wrong.text}
          </p>
        ) : null}
        {onlyNames ? null : (
          <>
            <button
              type="button"
              className="button-quiet option-add"
              aria-disabled={shut}
              onClick={add}
            >
              {say('option_add')}
            </button>
            <p className="field-hint">{say('options_note')}</p>
          </>
        )}
      </div>
      {closed.length === 0 ? null : (
        <section className="design-about">
          <h3 id={part('closed')}>{say('options_closed')}</h3>
          <ul className="option-list options-edit" aria-labelledby={part('closed')}>
            {closed.map((item) => (
              <li key={item.id} {...{ [ROW]: item.id }} className="option-row option-line">
                <span className="option-closed muted">{nameOf(item)}</span>
                {onlyNames ? null : (
                  <button
                    type="button"
                    className="button-quiet option-turn"
                    aria-label={say('options_open_name', { name: nameOf(item) })}
                    aria-disabled={shut}
                    onClick={(event) => {
                      turn(item, event.timeStamp)
                    }}
                  >
                    {say('options_open')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </form>
  )
}
