import { useEffect, useId, useState, type ReactElement, type ReactNode } from 'react'
import type { ManyAsked, RequiredAsked } from './sheet-work.ts'
import type { Group, OwnRefusal } from './groups.ts'
import type { ImportSession, ImportState } from './session.ts'
import type { ComparedView, LeftCell, LinePart, LineView, RowView } from './sheet-work.ts'
import type { ImportTarget } from './targets.ts'
import type { ImportTable } from './entry.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { countText, fileText, idsIn, leftText, sideText } from './words.ts'
import { WindowTable } from './WindowTable.tsx'

export type AskNames = (
  field: string,
  ids: readonly string[],
) => Promise<ReadonlyMap<string, string>>

export interface ListProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly state: ImportState
  readonly compared: ComparedView
  readonly table: ImportTable
  readonly targets: readonly ImportTarget[]
  readonly nameOf: (path: string) => string
  readonly askNames: AskNames
}

/** `onAnswered`: a question of the comparison has its answer, and the rows were asked about with it. */
type AskingProps = ListProps & { readonly onAnswered: () => void }

/** The own number of the record first, and where it belongs after it, as in the table. */
function NumberCell({
  parts,
  t,
}: {
  readonly parts: readonly string[]
  readonly t: Translate
}): ReactElement | null {
  const own = parts.at(-1) ?? ''
  return (
    <>
      <strong>{own === '' ? t('import_part_unread') : own}</strong>{' '}
      <span className="import-under">{parts.slice(0, -1).join(' / ')}</span>
    </>
  )
}
const inOne = (parts: readonly string[]): string => parts.join(' / ')

export function CountChips({
  locale,
  chips,
}: {
  readonly locale: Locale
  readonly chips: readonly {
    readonly n: number
    readonly text: string
    readonly isWrong?: boolean
  }[]
}): ReactElement {
  return (
    <ul className="paste-counts">
      {chips.map(({ n, text, isWrong = false }) => (
        <li key={text} className={isWrong && n > 0 ? 'is-wrong' : undefined}>
          <strong>{countText(n, locale)}</strong> {text}
        </li>
      ))}
    </ul>
  )
}

/** What the file would do, for the person to tick (decision 0034 §3). */
export function ComparedStep(props: AskingProps): ReactElement {
  const { t, locale, session, state, compared, nameOf } = props
  const { groups, changes, since } = compared
  const n = (count: number): string => countText(count, locale)
  const of = (group: 'differs' | 'former'): typeof changes =>
    changes.filter((one) => one.group === group)
  const sum = (all: typeof changes, what: 'count' | 'empty' | 'ticked'): number =>
    all.reduce((total, one) => total + one[what], 0)
  const [differs, former] = [of('differs'), of('former')]
  const [cells, empty] = [sum(differs, 'count'), sum(differs, 'empty')]
  const looked = groups.differs.count + groups.former.count
  const tickAll = (group: Group, count: number, ticked: number): ReactElement => (
    <TickAll
      label={t('import_tick_all')}
      {...{ count, ticked }}
      onTick={(isTicked) => {
        void session.tick({ group }, isTicked)
      }}
    />
  )
  return (
    <>
      <CountChips
        locale={locale}
        chips={[
          { n: groups.new.count, text: t('import_n_new') },
          { n: looked, text: t('import_n_differs') },
          { n: groups.same.count, text: t('import_n_same') },
          ...(groups.repeated.count === 0
            ? []
            : [{ n: groups.repeated.count, text: t('import_n_repeated') }]),
          { n: groups.refused.count, text: t('import_n_refused'), isWrong: true },
        ]}
      />
      {compared.ticksLost ? <p className="import-open">{t('import_ticks_lost')}</p> : null}
      <details className="import-more">
        <summary>{t('import_columns_seen')}</summary>
        <ul className="import-seen">
          {(state.mapping?.columns ?? []).flatMap(({ path, samples }) =>
            path === null ? (
              []
            ) : (
              <li key={path}>
                <strong>{nameOf(path)}</strong>{' '}
                {samples.map((one) => fileText(one, locale)).join(' · ')}
              </li>
            ),
          )}
        </ul>
      </details>
      {compared.required.map((one) => (
        <Required key={one.path} {...{ ...props, ...one }} />
      ))}
      {compared.many.map((one) => (
        <Many key={one.key} {...{ ...props, one }} />
      ))}
      {cells === 0 ? null : (
        <Part title={t('import_differs', { n: n(groups.differs.count) })}>
          <p className="paste-help">{t('import_ticked_help')}</p>
          <fieldset className="import-by-column">
            <legend>{t('import_by_column')}</legend>
            {differs.map(({ path, count, ticked }) => (
              <TickAll
                key={path}
                label={t('import_tick_column', { name: nameOf(path), n: n(count) })}
                {...{ count, ticked }}
                onTick={(isTicked) => {
                  void session.tick({ group: 'differs', path }, isTicked)
                }}
                isShown
              />
            ))}
          </fieldset>
          {cells === empty ? null : (
            <LineTable
              {...props}
              part="changed"
              count={cells - empty}
              label={t('import_differs', { n: n(groups.differs.count) })}
              all={tickAll('differs', cells, sum(differs, 'ticked'))}
            />
          )}
          {empty === 0 ? null : (
            <Folded title={t('import_empty_now', { n: n(empty) })}>
              <LineTable
                {...props}
                part="empty"
                count={empty}
                label={t('import_empty_now', { n: n(empty) })}
              />
            </Folded>
          )}
        </Part>
      )}
      {former.length === 0 ? null : (
        <Part title={t('import_former', { n: n(groups.former.count) })}>
          <LineTable
            {...props}
            part="former"
            count={sum(former, 'count')}
            label={t('import_former', { n: n(groups.former.count) })}
            all={tickAll('former', sum(former, 'count'), sum(former, 'ticked'))}
          />
        </Part>
      )}
      {since === 0 ? null : (
        <Part title={t('import_since', { n: n(since) })}>
          <p className="paste-help">{t('import_since_help')}</p>
          <LineTable
            {...props}
            part="since"
            count={since}
            label={t('import_since', { n: n(since) })}
          />
        </Part>
      )}
      {groups.similar.count === 0 ? null : (
        <Part title={t('import_similar', { n: n(groups.similar.count) })}>
          <p className="paste-help">{t('import_similar_help')}</p>
          <RowTable
            {...props}
            group="similar"
            label={t('import_similar', { n: n(groups.similar.count) })}
            all={tickAll('similar', groups.similar.count, groups.similar.ticked)}
          />
        </Part>
      )}
      {groups.binned.count === 0 ? null : (
        <Part title={t('import_binned', { n: n(groups.binned.count) })}>
          <RowTable
            {...props}
            group="binned"
            label={t('import_binned', { n: n(groups.binned.count) })}
            all={tickAll('binned', groups.binned.count, groups.binned.ticked)}
          />
        </Part>
      )}
      <RefusedList {...props} />
      <LeftList {...props} />
      {groups.new.count === 0 ? null : (
        <Folded title={t('import_new', { n: n(groups.new.count) })}>
          <RowTable
            {...props}
            group="new"
            label={t('import_new', { n: n(groups.new.count) })}
            all={tickAll('new', groups.new.count, groups.new.ticked)}
          />
        </Folded>
      )}
    </>
  )
}

function Part({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}): ReactElement | null {
  const id = useId()
  return (
    <section className="import-part" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  )
}
/** Drawn, and asked for, only once it is opened. */
function Folded({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}): ReactElement | null {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <details
      className="import-more"
      open={isOpen}
      onToggle={(event) => {
        setIsOpen(event.currentTarget.open)
      }}
    >
      <summary>{title}</summary>
      {isOpen ? children : null}
    </details>
  )
}

function TickAll({
  label,
  count,
  ticked,
  onTick,
  isShown = false,
}: {
  readonly label: string
  readonly count: number
  readonly ticked: number
  readonly onTick: (isTicked: boolean) => void
  readonly isShown?: boolean
}): ReactElement {
  return (
    <label className={isShown ? 'paste-check' : undefined}>
      <input
        type="checkbox"
        aria-label={label}
        ref={(box) => {
          if (box !== null) box.indeterminate = ticked > 0 && ticked < count
        }}
        checked={ticked === count}
        onChange={(event) => {
          onTick(event.target.checked)
        }}
      />
      {isShown ? <span>{label}</span> : null}
    </label>
  )
}

/** Names of the linked records that stand there now, a window at a time. */
function useNames(
  askNames: AskNames,
  targets: readonly ImportTarget[],
): {
  readonly names: ReadonlyMap<string, string>
  readonly learn: (lines: readonly LineView[]) => void
} {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  const learn = (lines: readonly LineView[]): void => {
    const wanted = lines.flatMap(({ cell }) => {
      const target = targets.find(({ path }) => path === cell.path)
      const isLinked = target?.rule.type === 'link' || target?.rule.type === 'party'
      const field = target?.spot?.field
      return isLinked && field !== undefined ? idsIn(cell.now).map((id) => ({ field, id })) : []
    })
    for (const [field, all] of Map.groupBy(wanted, (one) => one.field)) {
      const ids = [...new Set(all.map(({ id }) => id))].filter((id) => !names.has(id))
      if (ids.length === 0) continue
      void askNames(field, ids).then((found) => {
        if (found.size > 0) setNames((last) => new Map([...last, ...found]))
      })
    }
  }
  return { names, learn }
}

function LineTable(
  props: ListProps & {
    readonly part: LinePart
    readonly count: number
    readonly label: string
    readonly all?: ReactElement
  },
): ReactElement {
  const { t, locale, session, compared, table, targets, nameOf, askNames } = props
  const { part, count, label, all } = props
  const { names, learn } = useNames(askNames, targets)
  const isLinked = (path: string): boolean => {
    const type = targets.find((one) => one.path === path)?.rule.type
    return type === 'link' || type === 'party'
  }
  return (
    <WindowTable<LineView>
      {...{ label, count }}
      version={compared}
      load={async (from, most) => {
        const lines = await session.lines(part, from, most)
        learn(lines)
        return lines
      }}
      rowKey={({ index, cell }) => `${String(index)} ${cell.path}`}
      head={[
        {
          id: 'tick',
          name: all ?? <span className="visually-hidden">{t('import_tick_all')}</span>,
        },
        { id: 'row', name: t('import_row') },
        { id: 'number', name: t('import_number') },
        { id: 'column', name: t('import_column') },
        { id: 'now', name: t('import_now') },
        { id: 'next', name: t('import_next') },
      ]}
      cells={({ index, row, key, keyNow, cell, text, isTicked }) => [
        <input
          key="tick"
          type="checkbox"
          checked={isTicked}
          aria-label={t('import_tick_cell', { number: inOne(key), column: nameOf(cell.path) })}
          onChange={(event) => {
            void session.tick({ index, path: cell.path }, event.target.checked)
          }}
        />,
        row,
        <span key="number">
          <NumberCell parts={key} t={t} />
          {keyNow === null ? null : (
            <span className="import-under import-line">
              {t('import_former_row', { old: inOne(key), now: keyNow })}
            </span>
          )}
        </span>,
        nameOf(cell.path),
        sideText(cell.now, cell.path, table, names, { t, locale }),
        <strong key="next">
          {isLinked(cell.path) ? text : sideText(cell.next, cell.path, table, names, { t, locale })}
        </strong>,
      ]}
    />
  )
}

function RowTable(
  props: ListProps & {
    readonly group: Group
    readonly label: string
    readonly all: ReactElement
  },
): ReactElement {
  const { t, session, compared, group, label, all } = props
  const noteOf = ({ answer }: RowView): string =>
    answer.is === 'new' && answer.similar.length > 0
      ? t('import_similar_row', { names: answer.similar.map(({ key }) => key).join('; ') })
      : ''
  return (
    <WindowTable<RowView>
      {...{ label }}
      count={compared.groups[group].count}
      version={compared}
      load={(from, most) => session.list(group, from, most)}
      rowKey={({ index }) => String(index)}
      head={[
        { id: 'tick', name: all },
        { id: 'row', name: t('import_row') },
        { id: 'number', name: t('import_number') },
        { id: 'why', name: group === 'similar' ? t('import_note') : '' },
      ]}
      cells={(row) => [
        <input
          key="tick"
          type="checkbox"
          checked={row.isTicked}
          aria-label={t('import_tick_row', { number: inOne(row.key) })}
          onChange={(event) => {
            void session.tick({ index: row.index }, event.target.checked)
          }}
        />,
        row.row,
        <NumberCell key="number" parts={row.key} t={t} />,
        noteOf(row),
      ]}
    />
  )
}

const rowKeyOf = (code: string): MessageKey => `import_row_${code}` as MessageKey

/** Rows nothing is written of, each with why. */
export function RefusedList(props: ListProps): ReactElement | null {
  const { t, locale, session, compared, nameOf } = props
  const { count } = compared.groups.refused
  if (count === 0) return null
  const title = t('import_refused', { n: countText(count, locale) })
  const whyOf = ({ answer }: RowView): string => {
    if (answer.is !== 'own' && answer.is !== 'refused') return ''
    const code: OwnRefusal['code'] | (typeof answer)['code'] = answer.code
    const paths = answer.is === 'own' ? answer.paths : answer.fields.map(({ path }) => path)
    const why = t(rowKeyOf(code))
    const names = [...new Set(paths.map(nameOf))].join('; ')
    return names === '' ? why : t('import_row_why', { why, names })
  }
  return (
    <Part title={title}>
      <WindowTable<RowView>
        {...{ label: title, count }}
        version={compared}
        load={(from, most) => session.list('refused', from, most)}
        rowKey={({ index }) => String(index)}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'why', name: t('import_why') },
        ]}
        cells={(row) => [row.row, <NumberCell key="number" parts={row.key} t={t} />, whyOf(row)]}
      />
    </Part>
  )
}

/** A, B, …, AA: as Excel calls its columns. */
export function letterOf(column: number): string {
  let [left, letters] = [column, '']
  while (left > 0) {
    letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters
    left = Math.floor((left - 1) / 26)
  }
  return letters
}

/** Cells that are not written in rows that are, with their place in the file. */
export function LeftList(props: ListProps): ReactElement | null {
  const { t, locale, session, compared, targets, nameOf } = props
  const { left } = compared
  if (left === 0) return null
  const title = t('import_left', { n: countText(left, locale) })
  return (
    <Part title={title}>
      <p className="paste-help">
        {t(props.state.phase === 'compared' ? 'import_left_help' : 'import_left_help_done')}
      </p>
      <WindowTable<LeftCell>
        {...{ label: title, count: left }}
        version={compared}
        load={(from, most) => session.leftCells(from, most)}
        rowKey={({ row, path }) => `${String(row)} ${path}`}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'column', name: t('import_column') },
          { id: 'next', name: t('import_next') },
          { id: 'why', name: t('import_why') },
        ]}
        cells={({ row, column, path, code, text }) => [
          row,
          `${nameOf(path)}${column > 0 ? ` (${letterOf(column)})` : ''}`,
          <strong key="text">{fileText(text, locale)}</strong>,
          leftText(code, targets.find((one) => one.path === path)?.rule, { t, locale }),
        ]}
      />
    </Part>
  )
}

/** One value for all new rows that have none in a field that has to have one. */
function Required(props: AskingProps & RequiredAsked): ReactElement | null {
  const { t, locale, session, table, targets, nameOf, path, count, given, onAnswered } = props
  const [text, setText] = useState(given ?? '')
  const [isBad, setIsBad] = useState(false)
  const id = useId()
  const target = targets.find((one) => one.path === path)
  const list = [...table.columns, ...(table.others ?? [])].find((one) => one.path === path)?.list
  const options = (list === undefined ? undefined : table.lists[list])?.filter(
    ({ active }) => active,
  )
  if (target === undefined) return null
  const change = (value: string): void => {
    setText(value)
    setIsBad(false)
  }
  const helpId = `${id}-help`
  const field = {
    id,
    value: text,
    'aria-describedby': helpId,
    'aria-invalid': isBad,
  } as const
  return (
    <form
      className={given === null ? 'import-asked is-open' : 'import-asked'}
      onSubmit={(event) => {
        event.preventDefault()
        if (text.trim() === '') return
        void session.fillRequired(path, text).then((isTaken) => {
          setIsBad(!isTaken)
          if (isTaken) onAnswered()
        })
      }}
    >
      <label htmlFor={id}>
        <strong>{t('import_required', { n: countText(count, locale), name: nameOf(path) })}</strong>
      </label>
      <div className="import-answer">
        {options === undefined ? (
          <input
            {...field}
            type="text"
            autoComplete="off"
            onChange={(event) => {
              change(event.target.value)
            }}
          />
        ) : (
          <select
            {...field}
            onChange={(event) => {
              change(event.target.value)
            }}
          >
            <option value="" disabled>
              {t('import_pick')}
            </option>
            {options.map((option) => {
              const name = labelText(option.label, locale, option.id)
              return (
                <option key={option.id} value={name}>
                  {name}
                </option>
              )
            })}
          </select>
        )}
        <button
          type="submit"
          className="button-secondary"
          disabled={text.trim() === '' || text === given}
        >
          {t('import_required_set')}
        </button>
      </div>
      <p id={helpId} className={isBad ? 'import-open' : 'paste-help'}>
        {isBad
          ? t('import_required_bad', { name: nameOf(path) })
          : t(given === null ? 'import_required_help' : 'import_answered')}
      </p>
    </form>
  )
}

/** A text that is the number of several records: which of them is meant in the rows of one company. */
function Many({
  t,
  locale,
  session,
  targets,
  nameOf,
  askNames,
  onAnswered,
  one,
}: AskingProps & { readonly one: ManyAsked }): ReactElement {
  const fieldId = useId()
  const { key, path, text, ids, count, company, chosen } = one
  const [id, setId] = useState(chosen ?? '')
  const field = targets.find((target) => target.path === path)?.spot?.field
  const [names, setNames] = useState<ReadonlyMap<string, string> | null>(null)
  const asked = ids.join(' ')
  useEffect(() => {
    let isWanted = true
    const all = asked.split(' ')
    void (field === undefined ? Promise.resolve(new Map()) : askNames(field, all)).then((found) => {
      if (isWanted) setNames(found)
    })
    return () => {
      isWanted = false
    }
  }, [askNames, field, asked])
  const hasNone = names?.size === 0
  const said = { name: nameOf(path), text, n: countText(count, locale) }
  const owner = targets.find(({ isOwner }) => isOwner)?.path ?? ''
  return (
    <form
      className={chosen === null ? 'import-asked is-open' : 'import-asked'}
      onSubmit={(event) => {
        event.preventDefault()
        if (id !== '') void session.choose(key, id).then(onAnswered)
      }}
    >
      <label htmlFor={fieldId}>
        <strong>
          {company === null
            ? t('import_many', said)
            : company === ''
              ? t('import_many_of_none', { ...said, column: nameOf(owner) })
              : t('import_many_of', { ...said, company })}
        </strong>
      </label>
      <div className="import-answer">
        <select
          id={fieldId}
          value={names?.has(id) === true ? id : ''}
          aria-describedby={`${fieldId}-help`}
          onChange={(event) => {
            setId(event.target.value)
          }}
        >
          <option value="" disabled>
            {t('import_pick')}
          </option>
          {ids.flatMap((each) => {
            const name = names?.get(each)
            return name === undefined ? (
              []
            ) : (
              <option key={each} value={each}>
                {name}
              </option>
            )
          })}
        </select>
        <button type="submit" className="button-secondary" disabled={id === '' || id === chosen}>
          {t('import_many_set')}
        </button>
      </div>
      <p id={`${fieldId}-help`} className="paste-help">
        {t(
          hasNone ? 'import_many_names' : chosen === null ? 'import_many_help' : 'import_answered',
        )}
      </p>
    </form>
  )
}
