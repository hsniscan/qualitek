import type { ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { dayText } from '../grid/cell-value.ts'
import { LineTable, TickAll, type ListProps } from './ComparedStep.tsx'
import { numberText, type MovedGroup } from './groups.ts'
import type { MovedSaid, OwnSum } from './own-work.ts'
import { inOne, NumberCell, Part } from './parts.tsx'
import { countText } from './words.ts'
import type { MovedPart, RowView } from './sheet-work.ts'
import { WindowTable } from './WindowTable.tsx'

// What is said and asked of a file that was taken out of this table (decision 0035 §5, §7).

interface SumProps extends Pick<ListProps, 't' | 'locale' | 'session' | 'nameOf'> {
  readonly own: OwnSum
  readonly notCopied: readonly string[]
}
export function OwnSummary(props: SumProps): ReactElement {
  const { t, locale, session, nameOf, own, notCopied } = props
  const n = (count: number): string => countText(count, locale)
  const counts = { rows: n(own.rows), cells: n(own.cells), untouched: n(own.untouched) }
  return (
    <>
      <p>
        {t('import_own_made', { day: dayText(own.day, locale) })}{' '}
        {t(own.cells === 0 ? 'import_own_none' : 'import_own_touched', counts)}
      </p>
      {own.added === 0 ? null : <p>{t('import_own_added', { n: n(own.added) })}</p>}
      {notCopied.length === 0 ? null : (
        <p>{t('import_not_copied', { names: notCopied.map(nameOf).join('; ') })}</p>
      )}
      {own.cut === 0 ? null : <p>{t('import_own_cut', { n: n(own.cut) })}</p>}
      {own.isScattered ? <p className="import-open">{t('import_own_scattered')}</p> : null}
      {own.mixed.map(({ path, count, isRight }) => (
        <div key={path}>
          <p className="import-open">{t('import_mixed', { name: nameOf(path), n: n(count) })}</p>
          <label className="paste-check">
            <input
              type="checkbox"
              checked={isRight}
              onChange={(event) => {
                void session.sayMixed?.(path, event.target.checked)
              }}
            />
            {t('import_mixed_right')}
          </label>
        </div>
      ))}
    </>
  )
}

const TITLES = {
  renumbered: 'import_renumbered',
  copied: 'import_copied',
  taken: 'import_number_taken',
} as const
const ALL = {
  renumbered: { do: 'renumber' },
  copied: { do: 'new' },
  taken: null,
} as const satisfies Record<MovedGroup, MovedSaid | null>

const Choice = (props: {
  readonly text: string
  /** Of which row, for who does not see where it stands. */
  readonly of?: string
  readonly onSay: () => void
}): ReactElement => (
  <button
    type="button"
    className="button-secondary"
    aria-label={props.of === undefined ? undefined : `${props.text}: ${props.of}`}
    onClick={props.onSay}
  >
    {props.text}
  </button>
)

/** What the person may say of one row. Nothing said: nothing of it is written. */
function choicesOf(
  { answer, group }: RowView,
  t: Translate,
): readonly (readonly [string, MovedSaid])[] {
  if (answer.is !== 'moved') return []
  const { canRenumber, canOpen, holders } = answer
  return [
    ...(canRenumber && group === 'renumbered'
      ? [[t('import_say_renumber'), { do: 'renumber' }] as const]
      : []),
    ...(canOpen ? [[t('import_say_new'), { do: 'new' }] as const] : []),
    ...holders.map(
      ({ id, key }) =>
        [t('import_say_other', { key: numberText(key) }), { do: 'other', id }] as const,
    ),
  ]
}

/** Why the record of the row cannot have the new number; null: it can, or that is not what is asked. */
function whyNot(
  { answer, group }: RowView,
  { t, nameOf }: Pick<ListProps, 't' | 'nameOf'>,
): string | null {
  if (answer.is !== 'moved' || group !== 'renumbered' || answer.canRenumber) return null
  const { emptied = [], isHeldBeside, kept } = answer
  if (emptied.length > 0)
    return t('import_no_renumber_emptied', { names: emptied.map(nameOf).join('; ') })
  if (isHeldBeside === true) return t('import_no_renumber_beside')
  const [one] = kept
  return one === undefined
    ? t('import_no_renumber')
    : t('import_no_renumber_kept', { name: nameOf(one.path), text: one.text })
}

/** Rows whose number is another one than that of the record they were taken out as. */
export function MovedRows(
  props: ListProps & { readonly group: MovedGroup; readonly onAnswered: () => void },
): ReactElement | null {
  const { t, locale, session, compared, group } = props
  const { count } = compared.groups[group]
  if (count === 0) return null
  const title = t(TITLES[group], { n: countText(count, locale) })
  const most = group === 'copied' ? compared.moved.open : compared.moved.renumber
  // Only where it does something.
  const all = most === 0 ? null : ALL[group]
  const hasWhy = group === 'renumbered' && most < count
  // The button goes with the answer: what has the keyboard then the window says.
  const say = (part: MovedPart, said: MovedSaid): void => {
    void session.sayMoved?.(part, said).then(props.onAnswered)
  }
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_moved_help')}</p>
      {all === null ? null : (
        <p className="import-say-all">
          <Choice
            text={t(all.do === 'new' ? 'import_say_new_all' : 'import_say_renumber_all', {
              n: countText(most, locale),
            })}
            onSay={() => {
              say({ group }, all)
            }}
          />
        </p>
      )}
      <WindowTable<RowView>
        {...{ label: title, count, version: compared }}
        load={(from, most) => session.list(group, from, most)}
        rowKey={({ index }) => String(index)}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'was', name: t('import_taken_out_as') },
          ...(hasWhy ? [{ id: 'shut', name: t('import_why_no_renumber') }] : []),
          { id: hasWhy ? 'answer' : 'say', name: t('import_what_is_it') },
        ]}
        cells={(one) => [
          one.row,
          <NumberCell key="number" parts={one.key} t={t} />,
          one.answer.is === 'moved' ? numberText(one.answer.key) : '',
          ...(hasWhy ? [whyNot(one, props) ?? ''] : []),
          <span key="say" className="import-says">
            {choicesOf(one, t).map(([text, said]) => (
              <Choice
                key={text}
                text={text}
                of={inOne(one.key)}
                onSay={() => {
                  say({ index: one.index }, said)
                }}
              />
            ))}
            {one.answer.is === 'moved' && one.answer.canOpen && group === 'renumbered' ? (
              <span className="import-beside">
                {t('import_say_new_beside', { key: numberText(one.answer.key) })}
              </span>
            ) : null}
          </span>,
        ]}
      />
    </Part>
  )
}

/** Values the person deleted in the file (§6): only those that are ticked go from the program too. */
export function ClearedValues(props: ListProps): ReactElement | null {
  const { t, locale, session, compared, nameOf } = props
  const { count, together, ticked, wiped } = compared.clears
  if (count === 0) return null
  const title = t('import_clears', { n: countText(count, locale) })
  const all = (
    <TickAll
      label={t('import_tick_all')}
      {...{ count: together, ticked }}
      onTick={(isTicked) => void session.tick({ group: 'clears' }, isTicked)}
    />
  )
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_clears_help')}</p>
      {wiped.map((path) => (
        <p key={path} className="import-open">
          {t('import_clears_wiped', { name: nameOf(path) })}
        </p>
      ))}
      <LineTable
        {...{ ...props, count, label: title, part: 'clears' }}
        {...(together === 0 ? {} : { all })}
      />
    </Part>
  )
}

/** Rows whose mark nobody knows: what they would do goes by their number alone. */
export function LostRows({ t, locale, session, compared }: ListProps): ReactElement | null {
  const { count, ticked } = compared.groups.lost
  if (count === 0) return null
  const title = t('import_lost', { n: countText(count, locale) })
  const what = ({ answer }: RowView): string =>
    answer.is === 'differs'
      ? t('import_lost_changes', {
          key: numberText(answer.key),
          n: countText(answer.cells.length, locale),
        })
      : t('import_lost_opens')
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_lost_help')}</p>
      <WindowTable<RowView>
        {...{ label: title, count, version: compared }}
        load={(from, most) => session.list('lost', from, most)}
        rowKey={({ index }) => String(index)}
        head={[
          {
            id: 'tick',
            name: (
              <TickAll
                label={t('import_tick_all')}
                {...{ count, ticked }}
                onTick={(isTicked) => void session.tick({ group: 'lost' }, isTicked)}
              />
            ),
          },
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'what', name: t('import_what_happens') },
        ]}
        cells={(one) => [
          <input
            key="tick"
            type="checkbox"
            aria-label={t('import_write_row', { number: inOne(one.key) })}
            checked={one.isTicked}
            onChange={(event) => {
              void session.tick({ index: one.index }, event.target.checked)
            }}
          />,
          one.row,
          <NumberCell key="number" parts={one.key} t={t} />,
          what(one),
        ]}
      />
    </Part>
  )
}
