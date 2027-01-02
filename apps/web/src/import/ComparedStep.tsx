import { ClearedValues, LostRows, MovedRows, OwnSummary } from './OwnPart.tsx'
import { Fragment, useEffect, useId, useState, type ReactElement, type ReactNode } from 'react'
import type { ManyAsked, RequiredAsked } from './sheet-work.ts'
import { numberText, type Group, type WaitedBy } from './groups.ts'
import type { ImportSession, ImportState } from './session.ts'
import type {
  ComparedView,
  DifferentGroup,
  LeftCell,
  LinePart,
  LineView,
  RowView,
} from './sheet-work.ts'
import type { ImportTarget } from './targets.ts'
import type { ImportTable } from './entry.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { countText, fileText, idsIn, leftText, sideText } from './words.ts'
import { headingOf } from './ColumnsStep.tsx'
import { FixesUsed } from './fix/FixStep.tsx'
import { Folded, inOne, NumberCell, Part } from './parts.tsx'
import { ProblemsDownload } from './problems/ProblemsDownload.tsx'
import { letterOf } from './read/cells.ts'
import { RedList } from './RedList.tsx'
import { RefusedList } from './RefusedRows.tsx'
import { SpellingsUsed } from './SpellingQuestions.tsx'
import { WindowTable } from './WindowTable.tsx'
import { AskedParts } from './AskedParts.tsx'
import { Already, Bound } from './AlreadyPart.tsx'
import { Sharing } from './OwnerPart.tsx'
import { Called, columnsOf, ThenCompared, type SecondNames, type SecondSide } from './ThenPart.tsx'
import type { SecondActions } from './then-session.ts'

export type AskNames = (
  field: string,
  ids: readonly string[],
) => Promise<ReadonlyMap<string, string>>

/** What the lists do, of the records of the table or of those that are linked to them. */
type ListActions = Pick<
  SecondActions,
  | 'tick'
  | 'choose'
  | 'sayAlready'
  | 'sayAllAlready'
  | 'alreadyRows'
  | 'list'
  | 'lines'
  | 'leftCells'
  | 'redCells'
  | 'told'
> &
  // Only of the records of the table: a mark is of one of them.
  Partial<Pick<ImportSession, 'sayMoved' | 'sayMixed'>> &
  Partial<Pick<SecondActions, 'waitingRows'>>

export interface ListProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ListActions
  readonly state: ImportState
  readonly compared: ComparedView
  readonly table: ImportTable
  readonly targets: readonly ImportTarget[]
  readonly nameOf: (path: string) => string
  readonly askNames: AskNames
  /** Of the entry: a link -> the one that stands in for it. */
  readonly standIn: Readonly<Record<string, string>>
  /** Of the entry as well: the project is from before a file could open anything. */
  readonly isFromBefore: boolean
  /** And the program gives the numbers: what differs comes unticked. */
  readonly isNumbered: boolean
  /** Only where the records are those that are written second. */
  readonly second?: SecondNames | undefined
}
/** Of the records of the table. */
export type FirstProps = Omit<ListProps, 'session'> & { readonly session: ImportSession }

/** `onAnswered`: a question of the comparison has its answer, and the rows were asked about with it. */
type AskingProps = FirstProps & { readonly onAnswered: () => void }
interface WithSecond {
  /** What is linked to the records of the table; null: the rows are written once. */
  readonly side: SecondSide | null
  readonly secondList: ListProps | null
}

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

/** What the file would do, for the person to tick (decision 0034 §3); `secondList`: of what is linked to it. */
export function ComparedStep(props: AskingProps & WithSecond): ReactElement {
  const { secondList, onAnswered } = props
  const names = secondList?.second
  const own = (
    <>
      <CompareGroups {...props}>
        <SaidOfAll {...props} />
      </CompareGroups>
      <ProblemsDownload {...props} />
      <CompareLists {...props} />
    </>
  )
  if (secondList === null || names === undefined) return own
  return (
    <>
      <Called name={names.host}>{own}</Called>
      <ThenCompared {...{ ...secondList, second: names, onAnswered }} />
    </>
  )
}

/** What is said and asked of the whole file, and of the new rows in it. */
function SaidOfAll(props: AskingProps & WithSecond): ReactElement {
  const { t, locale, session, state, compared, nameOf, side } = props
  const n = (count: number): string => countText(count, locale)
  return (
    <>
      {compared.own === null ? null : (
        <OwnSummary
          {...{ t, locale, session, nameOf, own: compared.own, notCopied: compared.notCopied }}
        />
      )}
      {compared.openings.length === 0 ? null : (
        <p>
          {t('import_opens_first', {
            names: compared.openings
              .map(({ label, count }) =>
                t('import_opens_count', { n: n(count), name: labelText(label, locale, '') }),
              )
              .join(', '),
          })}
        </p>
      )}
      {compared.sharing === null ? null : (
        <Sharing {...{ t, locale, session, sharing: compared.sharing }} />
      )}
      {compared.ticksLost ? <p className="import-open">{t('import_ticks_lost')}</p> : null}
      {state.questions === null ? null : (
        <SpellingsUsed {...{ t, locale, nameOf, spellings: state.questions.spellings }} />
      )}
      {state.fixes === null ? null : <FixesUsed {...{ t, locale, nameOf, fixes: state.fixes }} />}
      <details className="import-more" open={state.mapping?.known != null}>
        <summary>{t('import_columns_seen')}</summary>
        <ul className="import-seen">
          {columnsOf(state).flatMap((column) => {
            const { at, path, isSecond, samples } = column
            const name = (isSecond ? side?.nameOf : nameOf) ?? nameOf
            return path === null
              ? []
              : [
                  <li key={at}>
                    <strong>
                      {t('import_column_to', { heading: headingOf(column, t), name: name(path) })}
                    </strong>{' '}
                    {samples.map((one) => fileText(one, locale)).join(' · ')}
                  </li>,
                ]
          })}
        </ul>
      </details>
      {compared.required.map((one) => (
        <Required key={one.path} {...{ ...props, ...one }} />
      ))}
      {compared.bound.map((one) => (
        <Bound key={one.holder} {...{ ...props, one }} />
      ))}
    </>
  )
}

/** How many there are of each group, and what the person ticks and answers in them. */
export function CompareGroups(
  props: ListProps & { readonly onAnswered: () => void; readonly children?: ReactNode },
): ReactElement {
  const { t, locale, session, compared, nameOf, isNumbered, second, children } = props
  const { groups, changes, since, drops, waiting = 0 } = compared
  const n = (count: number): string => countText(count, locale)
  const of = (group: DifferentGroup): typeof changes => changes.filter((one) => one.group === group)
  const sum = (all: typeof changes, what: 'count' | 'empty' | 'ticked'): number =>
    all.reduce((total, one) => total + one[what], 0)
  const [differs, former, elsewhere] = [of('differs'), of('former'), of('elsewhere')]
  const sinceTitle = compared.own === null ? 'import_since' : 'import_own_since'
  const mixed = (compared.own?.mixed ?? []).reduce(
    (sum, { count, isRight }) => sum + (isRight ? 0 : count),
    0,
  )
  const [cells, empty] = [sum(differs, 'count'), sum(differs, 'empty')]
  const hasAsked =
    changes.some(({ group }) => group === 'approval') ||
    compared.withdraws + compared.stands + compared.waits > 0
  const differsTitle = t(hasAsked ? 'import_at_once' : 'import_differs', {
    // Rows of which a value was only deleted are told of in their own list.
    n: n(hasAsked || compared.clears.count > 0 ? compared.atOnce : groups.differs.count),
  })
  const looked = groups.differs.count + groups.former.count + groups.elsewhere.count
  const elsewhereTitle =
    second === undefined
      ? t('import_elsewhere_now', { n: n(groups.elsewhere.count) })
      : t('import_then_elsewhere', { host: second.host, n: n(groups.elsewhere.count) })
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
          ...(waiting === 0 ? [] : [{ n: waiting, text: t('import_n_waiting'), isWrong: true }]),
          { n: groups.refused.count, text: t('import_n_refused'), isWrong: true },
        ]}
      />
      {children}
      {compared.many.map((one) => (
        <Fragment key={one.key}>
          {one.isUnsettled ? <Unsettled {...{ ...props, one }} /> : <Many {...{ ...props, one }} />}
        </Fragment>
      ))}
      {cells === 0 ? null : (
        <Part title={differsTitle}>
          {isNumbered ? <p className="paste-help">{t('import_numbered_help')}</p> : null}
          <p className="paste-help">
            {t(compared.own === null ? 'import_ticked_help' : 'import_own_ticked_help')}
          </p>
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
              label={differsTitle}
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
      <AskedParts {...props} />
      {elsewhere.length === 0 ? null : (
        <Part title={elsewhereTitle}>
          <p className="paste-help">
            {second === undefined
              ? t('import_elsewhere_now_help')
              : t('import_then_elsewhere_help', { host: second.host })}
          </p>
          <LineTable
            {...props}
            part="elsewhere"
            count={sum(elsewhere, 'count')}
            label={elsewhereTitle}
            all={tickAll('elsewhere', sum(elsewhere, 'count'), sum(elsewhere, 'ticked'))}
          />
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
      <MovedRows {...props} group="renumbered" />
      <MovedRows {...props} group="copied" />
      <MovedRows {...props} group="taken" />
      <LostRows {...props} />
      <ClearedValues {...props} />
      {mixed === 0 ? null : (
        <Part title={t('import_mixed_cells', { n: n(mixed) })}>
          <LineTable
            {...props}
            part="mixed"
            count={mixed}
            label={t('import_mixed_cells', { n: n(mixed) })}
          />
        </Part>
      )}
      {since === 0 ? null : (
        <Part title={t(sinceTitle, { n: n(since) })}>
          <p className="paste-help">
            {t(compared.own === null ? 'import_since_help' : 'import_own_since_help')}
          </p>
          <LineTable {...props} part="since" count={since} label={t(sinceTitle, { n: n(since) })} />
        </Part>
      )}
      {drops === 0 ? null : (
        <Part title={t('import_drops', { n: n(drops) })}>
          <p className="paste-help">{t('import_drops_help')}</p>
          <LineTable
            {...props}
            part="drops"
            count={drops}
            label={t('import_drops', { n: n(drops) })}
          />
        </Part>
      )}
      <Already {...props} />
      {groups.binned.count === 0 ? null : (
        <Part title={t('import_binned', { n: n(groups.binned.count) })}>
          <RowTable
            {...props}
            group="binned"
            label={t('import_binned', { n: n(groups.binned.count) })}
            all={tickAll('binned', groups.binned.count - groups.binned.held, groups.binned.ticked)}
          />
        </Part>
      )}
    </>
  )
}

/** Rows and cells that are not written, those that stay red, and the new ones. */
export function CompareLists(props: ListProps): ReactElement {
  const { t, locale, session, compared } = props
  const { groups } = compared
  const title = t('import_new', { n: countText(groups.new.count, locale) })
  return (
    <>
      <RefusedList {...props} />
      <RedList {...props} />
      <LeftList {...props} />
      {groups.new.count === 0 ? null : (
        <Folded title={title}>
          <RowTable
            {...props}
            group="new"
            label={title}
            all={
              <TickAll
                label={t('import_tick_all')}
                count={groups.new.count - groups.new.held}
                ticked={groups.new.ticked}
                onTick={(isTicked) => {
                  void session.tick({ group: 'new' }, isTicked)
                }}
              />
            }
          />
        </Folded>
      )}
    </>
  )
}

export function TickAll({
  label,
  name = label,
  count,
  ticked,
  onTick,
  isShown = false,
  isClosed = false,
}: {
  readonly label: string
  /** Where several stand under one another with the same label. */
  readonly name?: string
  readonly count: number
  readonly ticked: number
  readonly onTick: (isTicked: boolean) => void
  readonly isShown?: boolean
  readonly isClosed?: boolean
}): ReactElement {
  return (
    <label className={isShown ? 'paste-check' : undefined}>
      <input
        type="checkbox"
        aria-label={name}
        disabled={isClosed}
        ref={(box) => {
          if (box !== null) box.indeterminate = ticked > 0 && ticked < count
        }}
        checked={!isClosed && count > 0 && ticked === count}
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
    const owner = targets.find(({ isOwner }) => isOwner)?.spot?.field
    const wanted = lines.flatMap(({ cell, company }) => {
      const own = company === null || owner === undefined ? [] : [{ field: owner, id: company.now }]
      const target = targets.find(({ path }) => path === cell.path)
      const isLinked = target?.rule.type === 'link' || target?.rule.type === 'party'
      const field = target?.spot?.field
      const linked =
        isLinked && field !== undefined ? idsIn(cell.now).map((id) => ({ field, id })) : []
      return [...own, ...linked]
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

/** Who asked for a value that waits. */
const askerText = (by: WaitedBy, t: Translate): string => {
  if (by === null) return t('import_asker_own')
  return 'other' in by ? t('import_asker_other') : by.name
}

/** Of a file that was taken out of this table: why the cell waits for a yes (decision 0035 §5). */
const sinceWhy = ({ isTouchUnknown, sinceUnknown, isAgain }: LineView['cell']): MessageKey => {
  if (isTouchUnknown === true) return 'import_touch_unknown'
  if (isAgain === true) return 'import_since_again'
  return sinceUnknown === true ? 'import_since_unknown' : 'import_since_changed'
}

const NEXT_NAMES: Partial<Record<LinePart, MessageKey>> = {
  withdraws: 'import_back_asked',
  clears: 'import_clears_note',
}
const TICK_NAMES: Partial<Record<LinePart, MessageKey>> = {
  withdraws: 'import_tick_back',
  clears: 'import_tick_clear',
}
/** What the file would write is what the eye looks for; of a deleted value only notes stand there. */
const LineNext = (props: {
  readonly part: LinePart
  readonly children: ReactNode
}): ReactElement =>
  props.part === 'clears' ? <span>{props.children}</span> : <strong>{props.children}</strong>

/** What there is to know before a value is deleted (decision 0035 §6). */
const ClearedNotes = ({
  t,
  cell,
}: {
  readonly t: Translate
  readonly cell: LineView['cell']
}): ReactElement => (
  <>
    {[
      ...(cell.changedSince ? [sinceWhy(cell)] : []),
      ...(cell.approval === null ? [] : ['import_clears_asked' as const]),
      ...(cell.isOfRule === true ? ['import_clears_rule' as const] : []),
    ]
      .map((key) => t(key))
      .join(' ')}
  </>
)

export function LineTable(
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
  const hasWhy = part === 'since' && compared.own !== null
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
        {
          id: part === 'clears' ? 'why' : 'next',
          name: t(NEXT_NAMES[part] ?? 'import_next'),
        },
        ...(hasWhy ? [{ id: 'since', name: t('import_since_why') }] : []),
      ]}
      cells={({ index, row, key, keyNow, cell, text, isTicked, movedFrom, company }) => [
        <input
          key="tick"
          type="checkbox"
          checked={isTicked}
          aria-label={t(TICK_NAMES[part] ?? 'import_tick_cell', {
            number: inOne(key),
            column: nameOf(cell.path),
          })}
          onChange={(event) => {
            void session.tick({ index, path: cell.path }, event.target.checked)
          }}
        />,
        row,
        <span key="number">
          <NumberCell parts={key} t={t} />
          {keyNow === null ? null : (
            <span className="import-under import-line">
              {t('import_former_row', { old: inOne(key), now: numberText(keyNow) })}
            </span>
          )}
          {company === null ? null : (
            <span className="import-under import-line">
              {t('import_elsewhere_row', {
                now: names.get(company.now) ?? '…',
                next: company.text,
              })}
            </span>
          )}
        </span>,
        nameOf(cell.path),
        sideText(cell.now, cell.path, table, names, { t, locale }),
        <LineNext key="next" part={part}>
          {part === 'clears' ? (
            <ClearedNotes {...{ t, cell }} />
          ) : isLinked(cell.path) ? (
            text
          ) : (
            sideText(cell.asked ?? cell.next, cell.path, table, names, { t, locale })
          )}
          {part === 'withdraws' ? (
            <span className="import-under import-line">
              {t('import_back_next', {
                next: sideText(cell.next, cell.path, table, names, { t, locale }),
                who: askerText(cell.by ?? null, t),
              })}
            </span>
          ) : null}
          {cell.waited === undefined ? null : (
            <span className="import-under import-line">
              {t('import_waited', {
                who: askerText(cell.waited.by, t),
                asked: sideText(cell.waited.asked, cell.path, table, names, { t, locale }),
              })}
            </span>
          )}
          {cell.approval === null || part === 'approval' || part === 'clears' ? null : (
            <span className="import-under import-line">{t('import_needs_yes')}</span>
          )}
          {cell.next !== null && 'text' in cell.next ? (
            <span className="import-under import-line">{t('import_stays_red')}</span>
          ) : null}
          {cell.drops === undefined ? null : (
            <span className="import-under import-line">
              {t('import_drops_row', { parts: cell.drops.join(', ') })}
            </span>
          )}
          {movedFrom === null ? null : (
            <span className="import-under import-line">
              {t('import_fix_moved', { name: nameOf(movedFrom) })}
            </span>
          )}
        </LineNext>,
        ...(hasWhy ? [t(sinceWhy(cell))] : []),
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
      ]}
      cells={(row) => [
        <input
          key="tick"
          type="checkbox"
          checked={row.isTicked}
          disabled={row.isHeld}
          aria-label={t('import_tick_row', { number: inOne(row.key) })}
          onChange={(event) => {
            void session.tick({ index: row.index }, event.target.checked)
          }}
        />,
        row.row,
        <span key="number">
          <NumberCell parts={row.key} t={t} />
          {row.isMoved ? (
            <span className="import-under import-line">{t('import_fix_moved_in')}</span>
          ) : null}
        </span>,
      ]}
    />
  )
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

const saidOf = ({ locale, nameOf }: ListProps, { path, text, count }: ManyAsked) =>
  ({ name: nameOf(path), text, n: countText(count, locale) }) as const

/** The same, where nothing can be chosen as it is not known for which company. */
function Unsettled({ one, ...props }: ListProps & { readonly one: ManyAsked }): ReactElement {
  const { t } = props
  return (
    <div className="import-asked">
      <p>
        <strong>{t('import_many_unsettled', saidOf(props, one))}</strong>
      </p>
      <p className="paste-help">{t('import_many_unsettled_help')}</p>
    </div>
  )
}

/** Names of these records or companies; null: they have not come yet. */
function useNamesOf(
  askNames: AskNames,
  targets: readonly ImportTarget[],
  path: string | undefined,
  ids: readonly string[],
): ReadonlyMap<string, string> | null {
  const field = targets.find((target) => target.path === path)?.spot?.field
  const [names, setNames] = useState<ReadonlyMap<string, string> | null>(null)
  const asked = ids.join(' ')
  useEffect(() => {
    let isWanted = true
    if (asked === '') return undefined
    const all = asked.split(' ')
    void (field === undefined ? Promise.resolve(new Map()) : askNames(field, all)).then((found) => {
      if (isWanted) setNames(found)
    })
    return () => {
      isWanted = false
    }
  }, [askNames, field, asked])
  return names
}

/** A text that is the number of several records: which of them is meant in the rows of one company. */
function Many({
  one,
  ...props
}: ListProps & { readonly onAnswered: () => void; readonly one: ManyAsked }): ReactElement {
  const { t, session, targets, askNames, onAnswered } = props
  const fieldId = useId()
  const helpId = `${fieldId}-help`
  const { key, path, ids, company, chosen } = one
  const [id, setId] = useState(chosen ?? '')
  const names = useNamesOf(askNames, targets, path, ids)
  const owner = targets.find(({ isOwner }) => isOwner)?.path
  const isNamed = company === null || company.text !== null
  const companies = useNamesOf(askNames, targets, owner, isNamed ? [] : [company.id])
  const companyName = company === null ? null : (company.text ?? companies?.get(company.id) ?? '…')
  const hasNone = names?.size === 0
  // Whose a new record is has to be known before it is written.
  const isParty = targets.some((one) => one.path === path && one.rule.type === 'party')
  const unanswered = isParty ? 'import_many_help_party' : 'import_many_help'
  const open = chosen === null ? unanswered : 'import_answered'
  const help = hasNone ? 'import_many_names' : open
  const shown = names?.has(id) === true ? id : ''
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
          {companyName === null
            ? t('import_many', saidOf(props, one))
            : t('import_many_of', { ...saidOf(props, one), party: companyName })}
        </strong>
      </label>
      <div className="import-answer">
        <select
          id={fieldId}
          value={shown}
          aria-describedby={helpId}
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
        <button type="submit" className="button-secondary" disabled={shown === '' || id === chosen}>
          {t('import_many_set')}
        </button>
      </div>
      <p id={helpId} className="paste-help">
        {t(help)}
      </p>
    </form>
  )
}
