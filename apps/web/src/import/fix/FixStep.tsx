import { useId, useState, type ReactElement } from 'react'
import type { Locale, MessageKey, Translate } from '../../messages.ts'
import { NumberCell } from '../parts.tsx'
import type { ImportSession } from '../session.ts'
import { countText, fileText } from '../words.ts'
import { WindowTable } from '../WindowTable.tsx'
import type { Move } from './contract.ts'
import type { FixesView, FixRowView, FixView } from './fix-work.ts'

// "Düzeltme önerileri" (decision 0034 §4b): values that stand in a wrong column, each pattern with rows of the file
// before and after. Nothing is ticked when it is drawn, and there is no way to take all of them at once.

interface FixStepProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: Pick<ImportSession, 'sayFix' | 'fixRows'>
  readonly nameOf: (path: string) => string
  readonly fixes: FixesView
  /** To the columns, where a whole column goes to a wrong place. */
  readonly onEdit: () => void
}
/** Rows that are drawn before all are asked for. */
const SHOWN = 2
const STAYS = ''
/** An answer that is no place. */
const SAID: Readonly<Partial<Record<string, MessageKey>>> = {
  move: 'import_fix_move',
  leave: 'import_fix_leave',
}

/** What is moved as it is said now, or would be; of an open question nothing yet. */
const movesOf = ({ moves, from, said }: FixView): readonly Move[] => {
  const to = said?.do === 'move' ? said.to : undefined
  return from !== null && to !== undefined ? [{ from, to }] : moves
}
export const isMoving = ({ said }: FixView): boolean => said?.do === 'move'

const isSwap = ([one, other, ...more]: readonly Move[]): boolean =>
  more.length === 0 && one?.from === other?.to && one?.to === other?.from
function titleOf(
  fix: FixView,
  { t, locale, nameOf }: Pick<FixStepProps, 't' | 'locale' | 'nameOf'>,
): string {
  const n = countText(fix.count, locale)
  if (fix.from !== null) return t('import_fix_which', { n, name: nameOf(fix.from) })
  const [one] = fix.moves
  const names = { n, name: nameOf(one?.from ?? ''), other: nameOf(one?.to ?? '') }
  if (fix.moves.length === 1) return t('import_fix_one', names)
  if (fix.moves.length === 2 && isSwap(fix.moves)) return t('import_fix_swap', names)
  return t('import_fix_several', { n, m: countText(fix.moves.length, locale) })
}

export function FixStep(props: FixStepProps): ReactElement {
  const { t, nameOf, fixes, onEdit } = props
  return (
    <>
      {fixes.wrong.map((path) => (
        <section key={path} className="import-asked">
          <p>{t('import_fix_wrong', { name: nameOf(path) })}</p>
          <div className="import-answer">
            <button type="button" className="button-secondary" onClick={onEdit}>
              {t('import_known_edit')}
            </button>
          </div>
        </section>
      ))}
      {fixes.proposals.map((fix) => (
        <FixCard key={fix.id} {...props} fix={fix} />
      ))}
    </>
  )
}

function FixCard({ fix, ...props }: FixStepProps & { readonly fix: FixView }): ReactElement {
  const { t, locale, session, nameOf } = props
  const [isAll, setIsAll] = useState(false)
  const [id, whereId] = [useId(), useId()]
  const title = titleOf(fix, props)
  const { choices, from, last, closed, count } = fix
  const moves = movesOf(fix)
  const isClosed = moves.some((one) => closed.includes(one.from) || closed.includes(one.to))
  const shown = from === null ? [...new Set(moves.flatMap((one) => [one.from, one.to]))] : [from]
  if (from !== null) shown.push(...moves.map(({ to }) => to))
  /** What stands there once it is moved. */
  const after = ({ cells }: FixRowView, path: string): string => {
    const source = moves.find(({ to }) => to === path)?.from
    if (source !== undefined) return cells[source] ?? ''
    return moves.some((one) => one.from === path) ? '' : (cells[path] ?? '')
  }
  const textOf = (text: string): string =>
    text === '' ? t('import_empty') : fileText(text, locale)
  return (
    <section
      className={isMoving(fix) ? 'import-asked import-fix is-moving' : 'import-asked import-fix'}
      aria-labelledby={id}
    >
      {from === null ? (
        <label className="paste-check">
          <input
            type="checkbox"
            checked={isMoving(fix)}
            disabled={isClosed && !isMoving(fix)}
            onChange={(event) => {
              void session.sayFix({ id: fix.id, do: event.target.checked ? 'move' : 'leave' })
            }}
          />
          <strong id={id}>{title}</strong>
        </label>
      ) : (
        <>
          <p>
            <strong id={id}>{title}</strong>
          </p>
          <p className="paste-help">
            {t((choices ?? []).length > 1 ? 'import_fix_which_help' : 'import_fix_which_one')}
          </p>
          <div className="import-answer">
            <label htmlFor={whereId}>{t('import_fix_where')}</label>
            <select
              id={whereId}
              aria-describedby={id}
              value={fix.said?.do === 'move' ? fix.said.to : STAYS}
              onChange={(event) => {
                const { value: to } = event.target
                void session.sayFix(
                  to === STAYS ? { id: fix.id, do: 'leave' } : { id: fix.id, do: 'move', to },
                )
              }}
            >
              <option value={STAYS}>{t('import_fix_leave')}</option>
              {(choices ?? []).map((path) => (
                <option key={path} value={path} disabled={closed.includes(path)}>
                  {nameOf(path)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      {last === null ? null : (
        <p className="paste-help">
          {t('import_last_time', {
            answer: SAID[last] === undefined ? nameOf(last) : t(SAID[last]),
          })}
        </p>
      )}
      <WindowTable<FixRowView>
        label={title}
        count={isAll ? count : Math.min(SHOWN, count)}
        version={fix.id}
        load={(first, most) => session.fixRows(fix.id, first, most)}
        rowKey={({ row }) => String(row)}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          ...shown.flatMap((path) => [
            { id: `was ${path}`, name: t('import_fix_in_file', { name: nameOf(path) }) },
            ...(moves.length === 0 ? [] : [{ id: `then ${path}`, name: t('import_fix_after') }]),
          ]),
        ]}
        cells={(row) => [
          row.row,
          <NumberCell key="number" parts={row.key} t={t} />,
          ...shown.flatMap((path) => {
            const [was, then] = [row.cells[path] ?? '', after(row, path)]
            const isLeft = was !== ''
            return [
              <span key="was" className={isLeft ? 'import-fix-was' : 'import-under'}>
                {textOf(was)}
              </span>,
              ...(moves.length === 0
                ? []
                : [
                    <span key="then" className={then === '' ? 'import-under' : 'import-fix-then'}>
                      {textOf(then)}
                    </span>,
                  ]),
            ]
          }),
        ]}
      />
      {isAll || count <= SHOWN ? null : (
        <button
          type="button"
          className="button-quiet import-fix-all"
          onClick={() => {
            setIsAll(true)
          }}
        >
          {t('import_fix_all', { n: countText(count, locale) })}
        </button>
      )}
    </section>
  )
}

/** In the comparison: what the person has moved, each with its rows. */
export function FixesUsed({
  fixes,
  ...props
}: Pick<FixStepProps, 't' | 'locale' | 'nameOf'> & {
  readonly fixes: FixesView
}): ReactElement | null {
  const { t, locale, nameOf } = props
  const moving = fixes.proposals.filter(isMoving)
  if (moving.length === 0) return null
  return (
    <details className="import-more" open>
      <summary>{t('import_fix_used')}</summary>
      <ul className="import-seen">
        {moving.flatMap((fix) =>
          movesOf(fix).map(({ from, to }) => (
            <li key={`${fix.id} ${from}`}>
              {t('import_fix_moved_rows', {
                ...{ n: countText(fix.count, locale), name: nameOf(from), other: nameOf(to) },
              })}
            </li>
          )),
        )}
      </ul>
    </details>
  )
}
