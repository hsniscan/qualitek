import { memo, useEffect, useId, useRef, type ReactElement } from 'react'
import type { Proposal, ProposalGroup } from '../api/proposals-schema.ts'
import type { CellContext } from '../grid/cell-value.ts'
import { formatDay } from '../ui/show.ts'
import { windowText, type WindowKey } from './messages-windows.ts'
import {
  byRecord,
  chosenByBox,
  isAcceptable,
  isNamed,
  spotOf,
  valueText,
  type Names,
} from './proposals.ts'
import type { WaitingState } from './waiting-list.ts'
import { fieldText, whoText } from './window-props.ts'

/** For the eye; a screen reader is told which of the two is asked for. */
const ARROW = ' → '

interface Around {
  readonly context: CellContext
  readonly names: Names
  readonly timeZone: string
  readonly spots: WaitingState['spots']
  /** What else waits for the same places is known. */
  readonly isSure: boolean
  readonly onChoose: (one: Proposal, isChosen: boolean) => void
  readonly onChooseAll: (rows: readonly Proposal[], isChosen: boolean) => void
}
export interface WaitingGroupProps extends Around {
  readonly group: ProposalGroup
  readonly rows: readonly Proposal[]
  /** Not with a filter by a field: how many that leaves, the server does not say. */
  readonly hasCount: boolean
  readonly chosen: ReadonlySet<string>
}

/** What one company asked for with one file, or in the table (decision 0034 §7). */
export function WaitingGroup(props: WaitingGroupProps): ReactElement {
  const { group, rows, hasCount, chosen, ...around } = props
  const { context, timeZone } = around
  const { locale } = context
  const say = (key: WindowKey, params?: Readonly<Record<string, string>>): string =>
    windowText(locale, key, params)
  const titleId = useId()
  const { party, upload, from, until, values } = group
  const [first, last] = [from, until].map((day) => formatDay(day, locale, timeZone))
  const source = upload === null ? say('by_table') : (upload.fileName ?? say('by_excel'))
  const days = first === last ? first : say('days', { from: first ?? '', until: last ?? '' })
  return (
    <section aria-labelledby={titleId} className="proposals-group">
      <header>
        <h3 id={titleId}>{[party?.name ?? say('nobody'), source, days].join(', ')}</h3>
        {hasCount ? <span>{say('n_values', { n: values.toLocaleString(locale) })}</span> : null}
      </header>
      <ul>
        {byRecord(rows).map((own) => (
          <RecordRows
            key={own[0]?.recordId}
            {...around}
            rows={own}
            picked={own.flatMap(({ id }) => (chosen.has(id) ? [id] : [])).join(' ')}
          />
        ))}
      </ul>
    </section>
  )
}

interface RecordRowsProps extends Around {
  readonly rows: readonly Proposal[]
  /** The ids of those that are chosen: a text, so that the others need not be drawn anew. */
  readonly picked: string
}

const isSameRecord = (one: RecordRowsProps, other: RecordRowsProps): boolean =>
  one.picked === other.picked &&
  one.spots === other.spots &&
  one.context === other.context &&
  one.names === other.names &&
  one.isSure === other.isSure &&
  one.rows.length === other.rows.length &&
  one.rows.every((row, n) => row === other.rows[n])

const RecordRows = memo(function RecordRows(props: RecordRowsProps): ReactElement {
  const { context, names, rows, picked, spots, isSure, onChoose, onChooseAll } = props
  const { locale } = context
  const say = (key: WindowKey, params?: Readonly<Record<string, string>>): string =>
    windowText(locale, key, params)
  const key = rows[0]?.recordKey ?? say('no_number')
  const chosen = new Set(picked.split(' '))
  const boxed = chosenByBox(rows, spots, names)
  const count = boxed.filter(({ id }) => chosen.has(id)).length
  const isWhole = boxed.length > 0 && count === boxed.length
  const boxRef = useRef<HTMLInputElement>(null)
  const isPartly = count > 0 && !isWhole
  useEffect(() => {
    if (boxRef.current !== null) boxRef.current.indeterminate = isPartly
  }, [isPartly])
  const moved = rows.find((one) => one.moved !== null)?.moved ?? null
  const askers = [...new Set(rows.map(({ askedBy }) => whoText(askedBy, context)))].join(', ')
  return (
    <li className="proposals-record">
      <label className="proposals-key">
        <input
          ref={boxRef}
          type="checkbox"
          aria-label={say('choose_record', { key })}
          disabled={!isSure || boxed.length === 0}
          checked={isWhole}
          onChange={() => {
            onChooseAll(boxed, !isWhole)
          }}
        />
        <b>{key}</b>
        <span className="proposals-help">{say('asked_by', { name: askers })}</span>
      </label>
      {moved === null ? null : (
        <p className="proposals-note is-warning">
          {moved.party === null ? say('moved_unknown') : say('moved', { party: moved.party.name })}
        </p>
      )}
      <ul>
        {rows.map((one) => (
          <ValueRow
            key={one.id}
            {...{ context, names, one, keyText: key, onChoose }}
            isChosen={chosen.has(one.id)}
            others={(spots.get(spotOf(one)) ?? []).filter(({ id }) => id !== one.id)}
          />
        ))}
      </ul>
    </li>
  )
}, isSameRecord)

function ValueRow({
  context,
  names,
  one,
  keyText,
  isChosen,
  others,
  onChoose,
}: Pick<Around, 'context' | 'names' | 'onChoose'> & {
  readonly one: Proposal
  readonly keyText: string
  readonly isChosen: boolean
  /** What else waits for the same place. */
  readonly others: readonly Proposal[]
}): ReactElement {
  const { locale } = context
  const say = (key: WindowKey, params?: Readonly<Record<string, string>>): string =>
    windowText(locale, key, params)
  const noteId = useId()
  const { path, before, value, now, isChanged, isUnreadable, isOvertaken } = one
  const text = (said: unknown): string => valueText(said, path, names, context) ?? say('empty')
  const isOpen = isAcceptable(one, names)
  const closed = isUnreadable
    ? [say('unreadable')]
    : isChanged
      ? [say('changed', { now: text(now) })]
      : isNamed(one, names)
        ? []
        : [say('unnamed')]
  const notes = [
    ...closed,
    ...(others.length === 0
      ? []
      : [
          say('contested', {
            others: others
              .map((other) =>
                say('contested_one', {
                  ...{ value: text(other.value), party: other.party?.name ?? say('nobody') },
                }),
              )
              .join(', '),
          }),
        ]),
    ...(isOvertaken && isOpen ? [say('overtaken')] : []),
  ]
  return (
    <li className={isOpen ? 'proposals-value' : 'proposals-value is-closed'}>
      <label>
        <input
          type="checkbox"
          aria-describedby={notes.length === 0 ? undefined : noteId}
          checked={isChosen}
          onChange={({ currentTarget }) => {
            onChoose(one, currentTarget.checked)
          }}
        />
        <span className="visually-hidden">{keyText} </span>
        <span className="proposals-field">{fieldText(names, path, context)}</span>
        <span>
          <span className="visually-hidden">{say('from')} </span>
          <span className="proposals-old">{text(before)}</span>
          <span aria-hidden="true">{ARROW}</span>
          <span className="visually-hidden"> {say('to')} </span>
          <b>{isUnreadable ? context.t('grid_unshown') : text(value)}</b>
        </span>
      </label>
      {notes.length === 0 ? null : (
        <p id={noteId} className="proposals-note is-warning">
          {notes.join(' ')}
        </p>
      )}
    </li>
  )
}
