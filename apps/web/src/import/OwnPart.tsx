import { useState, type ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { dayText } from '../grid/cell-value.ts'
import type { ListProps } from './ComparedStep.tsx'
import type { MovedGroup } from './groups.ts'
import type { MovedSaid, OwnSum } from './own-work.ts'
import { NumberCell, Part } from './parts.tsx'
import { countText } from './words.ts'
import type { RowView } from './sheet-work.ts'
import { WindowTable } from './WindowTable.tsx'

// What is said and asked of a file that was taken out of this table (decision 0035 §5, §7).

interface SumProps extends Pick<ListProps, 't' | 'locale' | 'session' | 'nameOf'> {
  readonly own: OwnSum
}
export function OwnSummary({ t, locale, session, nameOf, own }: SumProps): ReactElement {
  const n = (count: number): string => countText(count, locale)
  const counts = { rows: n(own.rows), cells: n(own.cells), untouched: n(own.untouched) }
  return (
    <>
      <p>
        {t('import_own_made', { day: dayText(own.day, locale) })}{' '}
        {t(own.cells === 0 ? 'import_own_none' : 'import_own_touched', counts)}
      </p>
      {own.emptied === 0 ? null : <p>{t('import_own_emptied', { n: n(own.emptied) })}</p>}
      {own.isScattered ? <p className="import-open">{t('import_own_scattered')}</p> : null}
      {own.mixed.map(({ path, count, isRight }) => (
        <div key={path} className="import-open">
          <p>{t('import_mixed', { name: nameOf(path), n: n(count) })}</p>
          <label className="check">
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

const Choice = (props: { readonly text: string; readonly onSay: () => void }): ReactElement => (
  <button type="button" className="button button-small" onClick={props.onSay}>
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
    ...holders.map(({ id, key }) => [t('import_say_other', { key }), { do: 'other', id }] as const),
  ]
}

/** Rows whose number is another one than that of the record they were taken out as. */
export function MovedRows(props: ListProps & { readonly group: MovedGroup }): ReactElement | null {
  const { t, locale, session, compared, group } = props
  const { count } = compared.groups[group]
  if (count === 0) return null
  const title = t(TITLES[group], { n: countText(count, locale) })
  const all = ALL[group]
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_moved_help')}</p>
      {all === null ? null : (
        <Choice
          text={t(all.do === 'new' ? 'import_say_new_all' : 'import_say_renumber_all')}
          onSay={() => void session.sayMoved?.({ group }, all)}
        />
      )}
      <WindowTable<RowView>
        {...{ label: title, count, version: compared }}
        load={(from, most) => session.list(group, from, most)}
        rowKey={({ index }) => String(index)}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'was', name: t('import_taken_out_as') },
          { id: 'say', name: t('import_what_is_it') },
        ]}
        cells={(one) => [
          one.row,
          <NumberCell key="number" parts={one.key} t={t} />,
          one.answer.is === 'moved' ? one.answer.key : '',
          <span key="say">
            {choicesOf(one, t).map(([text, said]) => (
              <Choice
                key={text}
                text={text}
                onSay={() => void session.sayMoved?.({ index: one.index }, said)}
              />
            ))}
          </span>,
        ]}
      />
    </Part>
  )
}

/** Rows whose mark nobody knows: what they would do goes by their number alone. */
export function LostRows({ t, locale, session, compared }: ListProps): ReactElement | null {
  const { count, ticked } = compared.groups.lost
  const [isAsked, setAsked] = useState(false)
  if (count === 0) return null
  const title = t('import_lost', { n: countText(count, locale) })
  const what = ({ answer }: RowView): string =>
    answer.is === 'differs'
      ? t('import_lost_changes', { key: answer.key, n: countText(answer.cells.length, locale) })
      : t('import_lost_opens')
  return (
    <Part title={title}>
      <p className="paste-help">{t('import_lost_help')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={isAsked && ticked === count}
          onChange={(event) => {
            setAsked(event.target.checked)
            void session.tick({ group: 'lost' }, event.target.checked)
          }}
        />
        {t('import_tick_all')}
      </label>
      <WindowTable<RowView>
        {...{ label: title, count, version: compared }}
        load={(from, most) => session.list('lost', from, most)}
        rowKey={({ index }) => String(index)}
        head={[
          { id: 'tick', name: t('import_write_it') },
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'what', name: t('import_what_happens') },
        ]}
        cells={(one) => [
          <input
            key="tick"
            type="checkbox"
            aria-label={one.key.join(' / ')}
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
