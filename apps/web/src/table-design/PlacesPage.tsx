import { useId, useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { ColumnPlaces } from '../api/views-client.ts'
import { idList } from '../people/parts.tsx'
import { labelText } from '../ui/show.ts'
import type { ColumnSeen } from './design-state.ts'
import { besideText, errorOf, placeCountText, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import {
  inTable,
  namesOf,
  newPlaces,
  placeOfNew,
  removable,
  withPlaceName,
  type LinkPlace,
  type NewPlace,
  type PlaceNames,
  type PlacesDraft,
  type PlacesNow,
  type TextOf,
} from './places-draft.ts'
import { usedLines } from './removal-text.ts'
import { ROW } from './use-row-drag.ts'

export interface PlacesPageProps extends Words {
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly column: ColumnSeen
  /** Null: the page has not been read. */
  readonly now: PlacesNow | null
  readonly draft: PlacesDraft
  /** `row`: the one it is said of; null: all of them. */
  readonly wrong: {
    readonly row: string | null
    readonly part: keyof PlaceNames
    readonly text: string
  } | null
  readonly isBusy: boolean
  /** For a moment no press is taken. */
  readonly isQuiet: boolean
  readonly onWrite: (change: (draft: PlacesDraft) => PlacesDraft) => void
  readonly onNext: () => void
  readonly onRead: () => void
}

/** The places of a link: what each is called, one more, and one less (decision 0031, 6b-5). */
export function PlacesPage(props: PlacesPageProps): ReactElement {
  const { t, locale, column, now, onRead } = props
  const say = sayDesign(locale)
  if (now !== null && column.page?.places !== undefined)
    return <Places {...props} now={now} limit={column.page.places.limit} />
  if (column.unread === null)
    return (
      <p role="status" className="design-pad muted">
        {say('reading')}
      </p>
    )
  return (
    <div className="design-pad">
      <AlertBox lines={[errorOf(column.unread, { t, locale })]} />
      <button type="button" className="button-secondary" onClick={onRead}>
        {say('read_again')}
      </button>
    </div>
  )
}

type Limit = ColumnPlaces['limit']
function Places(
  props: PlacesPageProps & { readonly now: PlacesNow; readonly limit: Limit },
): ReactElement {
  const { t, locale, id: formId, now, limit, draft, wrong, isBusy, isQuiet, onWrite } = props
  const say = sayDesign(locale)
  const own = useId()
  const part = (name: string): string => `${own}-${name}`
  const formRef = useRef<HTMLFormElement>(null)
  /** What takes the focus once the rows are drawn anew. */
  const next = useRef<{ readonly id: string | null; readonly what: string } | null>(null)
  useLayoutEffect(() => {
    const to = next.current
    next.current = null
    if (to === null) return
    const rows = [...(formRef.current?.querySelectorAll(`[${ROW}]`) ?? [])]
    const row = rows.find((one) => one.getAttribute(ROW) === to.id)
    const add = formRef.current?.querySelector<HTMLElement>('.option-add')
    ;(row?.querySelector<HTMLElement>(to.what) ?? add)?.focus()
  }, [draft])

  const textOf: TextOf = (label) => (label === null ? '' : labelText(label, locale, ''))
  const shut = isBusy || isQuiet
  const last = removable(now.items)
  const highest = Math.max(...now.items.map(({ place }) => place))
  const isFull = now.items.length + draft.added.length >= limit
  const cannotAdd = shut || isFull || draft.removed !== null
  const items = inTable(now)
  const headings = [
    ...new Set([
      ...items.map((item) => namesOf(draft, item, textOf).group),
      ...draft.added.map(({ group }) => group),
    ]),
  ].filter((group) => group.trim() !== '')

  const add = (): void => {
    if (cannotAdd) return
    const id = crypto.randomUUID()
    next.current = { id, what: 'input' }
    onWrite((all) => ({
      ...all,
      added: [...all.added, { id, group: '', label: '', after: null }],
    }))
  }
  const writeNew = (id: string, change: Partial<NewPlace>): void => {
    onWrite((all) => ({
      ...all,
      added: all.added.map((one) => (one.id === id ? { ...one, ...change } : one)),
    }))
  }

  const box = (
    row: string,
    what: keyof PlaceNames,
    label: string,
    value: string,
    about: string | null,
    onType: (text: string) => void,
  ): ReactElement => {
    const isWrong = wrong !== null && wrong.row === row && wrong.part === what
    return (
      <div className="input-row">
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          readOnly={isBusy}
          data-part={what}
          list={what === 'group' ? part('headings') : undefined}
          aria-label={label}
          aria-invalid={isWrong}
          aria-describedby={idList(isWrong ? part('wrong') : null, about)}
          value={value}
          onChange={(event) => {
            onType(event.target.value)
          }}
        />
      </div>
    )
  }
  const row = (id: string, boxes: ReactNode, button: ReactNode, more: ReactNode): ReactElement => (
    <li key={id} {...{ [ROW]: id }} className="option-row">
      <div className="place-line">
        {boxes}
        {button}
      </div>
      {wrong?.row === id ? (
        <p id={part('wrong')} role="alert" className="field-error">
          {wrong.text}
        </p>
      ) : null}
      {more}
    </li>
  )

  /** Why the last one cannot go; null: it can. */
  const whyKept = ({ filled, isWritten, keptBy }: LinkPlace): ReactNode => {
    if (filled > 0)
      return placeCountText(filled, locale, ['places_kept_filled', 'places_kept_filled_one'])
    if (isWritten) return say('places_kept_written')
    if (keptBy.length === 0) return null
    return (
      <>
        {say('places_kept_by')} {usedLines(keptBy, { t, locale }).join('; ')}
      </>
    )
  }
  const rowOf = (item: LinkPlace): ReactElement => {
    const { place, name, filled, isInTable } = item
    const id = String(place)
    const called = textOf(name)
    const typed = namesOf(draft, item, textOf)
    const isGoing = draft.removed === place
    const write = (what: keyof PlaceNames) => (text: string) => {
      if (!isGoing) onWrite((all) => withPlaceName(all, item, what, text, textOf))
    }
    // Only of the last one there is a button: the number of any other would go to another place.
    const isLast = place === highest && now.items.length > 1
    const why = isLast ? whyKept(item) : null
    const canGo = last?.place === place && newPlaces(draft).length === 0
    const about = part(`about-${id}`)
    const turn = (): void => {
      if (shut || !canGo) return
      next.current = { id, what: 'button' }
      // A row nobody has written in goes: once filled in it would stand against the one that goes.
      onWrite((all) => ({ ...all, added: [], removed: isGoing ? null : place }))
    }
    return row(
      id,
      <>
        {box(
          id,
          'group',
          say('places_group_of', { name: called }),
          typed.group,
          about,
          write('group'),
        )}
        {box(
          id,
          'label',
          say('places_label_of', { name: called }),
          typed.label,
          about,
          write('label'),
        )}
      </>,
      isLast ? (
        <button
          type="button"
          className="button-quiet option-turn"
          aria-label={say(isGoing ? 'places_keep_of' : 'places_remove_of', { name: called })}
          // Not `disabled`: it can be reached with the keyboard, so that the reason is heard.
          aria-disabled={shut || !canGo}
          aria-describedby={about}
          onClick={turn}
        >
          {say(isGoing ? 'places_keep' : 'places_remove')}
        </button>
      ) : null,
      <p id={about} className="field-hint">
        {isGoing
          ? say('places_removed')
          : (why ??
            placeCountText(filled, locale, [
              'places_filled',
              'places_filled_one',
              'places_filled_none',
            ]))}
        {isInTable ? null : `${t('list_separator')}${say('places_not_in_table')}`}
      </p>,
    )
  }
  const newRow = (one: NewPlace, at: number): ReactElement => {
    const { id, group, label } = one
    const called = say('places_new', { n: String(at + 1) })
    const where = part(`where-${id}`)
    return row(
      id,
      <>
        {box(id, 'group', say('places_group_of', { name: called }), group, null, (text) => {
          writeNew(id, { group: text })
        })}
        {box(id, 'label', say('places_label_of', { name: called }), label, null, (text) => {
          writeNew(id, { label: text })
        })}
      </>,
      <button
        type="button"
        className="button-quiet option-turn"
        aria-label={say('places_take_out_of', { name: called })}
        aria-disabled={shut}
        onClick={() => {
          if (shut) return
          const beside = draft.added[at + 1] ?? draft.added[at - 1]
          next.current = { id: beside?.id ?? null, what: 'button' }
          onWrite((all) => ({ ...all, added: all.added.filter((other) => other.id !== id) }))
        }}
      >
        {say('places_take_out')}
      </button>,
      <div className="field">
        <label htmlFor={where}>{say('places_where')}</label>
        <div className="input-row">
          <select
            id={where}
            disabled={isBusy}
            value={placeOfNew(draft, one, now, textOf)}
            onChange={(event) => {
              writeNew(id, { after: event.target.value })
            }}
          >
            {now.beside.map((place) => (
              <option key={place.after} value={place.after}>
                {besideText(place, locale)}
              </option>
            ))}
          </select>
        </div>
        <p className="field-hint">{say('places_new_text')}</p>
      </div>,
    )
  }

  return (
    <form
      ref={formRef}
      id={formId}
      className="design-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        props.onNext()
      }}
    >
      <div className="design-fact">
        <p>{say('places_about')}</p>
      </div>
      <div className="field">
        <div className="place-line place-heads" aria-hidden>
          <span>{say('places_group')}</span>
          <span>{say('places_label')}</span>
        </div>
        <datalist id={part('headings')}>
          {headings.map((group) => (
            <option key={group} value={group} />
          ))}
        </datalist>
        <ul className="option-list places-edit">
          {items.map(rowOf)}
          {draft.added.map(newRow)}
        </ul>
        {/* Under the list, where the focus goes. */}
        {wrong !== null && wrong.row === null ? (
          <p role="alert" tabIndex={-1} className="field-error options-wrong">
            {wrong.text}
          </p>
        ) : null}
        <button
          type="button"
          className="button-quiet option-add"
          aria-disabled={cannotAdd}
          aria-describedby={part('note')}
          onClick={add}
        >
          {say('places_add')}
        </button>
        {draft.added.length === 0 ? null : (
          <p className="field-hint">{say('places_same_heading')}</p>
        )}
        <p id={part('note')} className="field-hint">
          {say('places_note', { n: String(limit) })}
        </p>
      </div>
    </form>
  )
}
