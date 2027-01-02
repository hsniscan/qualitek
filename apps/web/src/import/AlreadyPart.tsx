import type { ReactElement } from 'react'
import type { AlreadyPart, AlreadySaid } from './already-work.ts'
import type { FirstProps, ListProps } from './ComparedStep.tsx'
import { Folded, inOne, NumberCell, Part } from './parts.tsx'
import type { AlreadyRowView, BoundAsked } from './sheet-work.ts'
import { WindowTable } from './WindowTable.tsx'
import { countText } from './words.ts'

// "Zaten var": rows that may be a record that is there (decision 0034 §4). What each of them is, the person says; no
// tick of a whole group opens one.

function YesOrNo({
  text,
  help,
  yes,
  no,
  said,
  onSay,
}: {
  readonly text: string
  readonly help?: string
  readonly yes: string
  readonly no: string
  readonly said: boolean | null
  readonly onSay: (isYes: boolean) => void
}): ReactElement {
  return (
    <div
      className={said === null ? 'import-asked is-open' : 'import-asked'}
      role="group"
      aria-label={text}
    >
      <p>{text}</p>
      <div className="import-answer">
        {[true, false].map((isYes) => (
          <button
            key={String(isYes)}
            type="button"
            className="button-secondary"
            aria-pressed={said === isYes}
            onClick={() => {
              if (said !== isYes) onSay(isYes)
            }}
          >
            {isYes ? yes : no}
          </button>
        ))}
      </div>
      {help === undefined ? null : <p className="paste-help">{help}</p>}
    </div>
  )
}

/** A record has the number another link lends: whether it is meant is asked once, and never taken for granted. */
export function Bound({ one, ...props }: FirstProps & { readonly one: BoundAsked }): ReactElement {
  const { t, locale, session, nameOf } = props
  const { holder, by, rows, count, examples, said } = one
  const names = examples.join(', ')
  const more = count - examples.length
  return (
    <YesOrNo
      text={t('import_bound', {
        ...{ name: nameOf(holder), other: nameOf(by), n: countText(rows, locale) },
        names: more === 0 ? names : t('import_opens_more', { names, n: countText(more, locale) }),
      })}
      {...(said === null ? { help: t('import_bound_help') } : {})}
      yes={t('import_bound_yes')}
      no={t('import_bound_no')}
      said={said}
      onSay={(isYes) => {
        void session.sayBound(isYes)
      }}
    />
  )
}

export function Already(
  props: ListProps & { readonly onAnswered: () => void },
): ReactElement | null {
  const { t, locale, session, compared, standIn, nameOf, onAnswered } = props
  const { together, alone, moved } = compared.already
  const all = together.count + alone.count
  if (all + moved === 0) return null
  const n = (count: number): string => countText(count, locale)
  const holders = Object.keys(standIn).map(nameOf)
  return (
    <Part title={t('import_similar', { n: n(all) })}>
      {moved === 0 ? null : (
        <p role="alert" className="import-open">
          {t('import_already_moved', { n: n(moved) })}
        </p>
      )}
      {together.count === 0 ? null : (
        <>
          <YesOrNo
            text={t('import_already_all', { n: n(together.count), name: holders.join(', ') })}
            yes={t('import_already_yes')}
            no={t('import_already_no')}
            said={together.said === null ? null : together.said === 'yes'}
            onSay={(isYes) => {
              void session.sayAllAlready(isYes).then(onAnswered)
            }}
          />
          <Folded title={t('import_already_rows', { n: n(together.count) })}>
            <Rows {...props} part="together" count={together.count} />
          </Folded>
        </>
      )}
      {alone.count === 0 ? null : (
        <>
          <p>
            <strong>{t('import_already_alone', { n: n(alone.count) })}</strong>
          </p>
          <p className="paste-help">{t('import_already_help')}</p>
          <Rows {...props} part="alone" count={alone.count} />
        </>
      )}
    </Part>
  )
}

const WHY = {
  stand_in: 'import_already_same',
  spelling: 'import_already_spelling',
  no_part: 'import_already_no_part',
} as const

function Rows(
  props: ListProps & { readonly part: AlreadyPart; readonly count: number },
): ReactElement {
  const { t, session, compared, standIn, nameOf, part, count } = props
  const other = Object.values(standIn).map(nameOf).join(', ')
  const isAlone = part === 'alone'
  const noteOf = ({ similar, takenByRow }: AlreadyRowView): string =>
    similar
      .map(({ key, why }, at) => {
        const row = takenByRow[at] ?? null
        return row === null
          ? t(WHY[why], { other, number: key })
          : t('import_already_taken', { number: key, row: String(row) })
      })
      .join('; ')
  return (
    <WindowTable<AlreadyRowView>
      label={t(isAlone ? 'import_already_alone' : 'import_already_rows', { n: String(count) })}
      count={count}
      version={compared}
      load={(from, most) => session.alreadyRows(part, from, most)}
      rowKey={({ index }) => String(index)}
      head={[
        { id: 'row', name: t('import_row') },
        { id: 'number', name: t('import_number') },
        { id: 'why', name: t('import_note') },
        ...(isAlone ? [{ id: 'which', name: t('import_already_ask') }] : []),
      ]}
      cells={(row) => [
        row.row,
        <NumberCell key="number" parts={row.key} t={t} />,
        noteOf(row),
        ...(isAlone ? [<Which key="which" {...{ t, session, row }} />] : []),
      ]}
    />
  )
}

/** The record that is there, one of its own, or none: unanswered the row is not written. */
function Which({
  t,
  session,
  row,
}: Pick<ListProps, 't' | 'session'> & { readonly row: AlreadyRowView }): ReactElement {
  const { index, key, said, similar, takenByRow, isHeld } = row
  const value = said === null ? '' : typeof said === 'string' ? said : said.as
  return (
    <select
      value={value}
      aria-label={t('import_already_of', { number: inOne(key) })}
      onChange={({ target }) => {
        const chosen = target.value
        const next: AlreadySaid = chosen === 'apart' || chosen === 'leave' ? chosen : { as: chosen }
        void session.sayAlready(index, next)
      }}
    >
      <option value="" disabled>
        {t('import_already_ask')}
      </option>
      {similar.flatMap(({ id, key: number, canWrite }, at) =>
        canWrite
          ? [
              <option key={id} value={id} disabled={(takenByRow[at] ?? null) !== null}>
                {t('import_already_as', { number })}
              </option>,
            ]
          : [],
      )}
      <option value="apart" disabled={isHeld}>
        {t('import_already_apart')}
      </option>
      <option value="leave">{t('import_already_leave')}</option>
    </select>
  )
}
