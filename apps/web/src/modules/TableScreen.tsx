import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react'
import type { ErrorCode } from '../api/contract.ts'
import type { TableView } from '../api/views-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import { cleared, FilterBar } from '../grid/filters/FilterBar.tsx'
import { isNarrowed, nextSort } from '../grid/filters/query.ts'
import { givenValues } from '../grid/filters/given-values.ts'
import { ResetNote } from '../grid/columns/ResetNote.tsx'
import { GridPanel, type NewRowProps } from '../grid/GridPanel.tsx'
import { markChoices } from '../grid/marks/mark-filters.ts'
import { OpenRecord } from '../grid/open-record.ts'
import type { WasInRef } from '../grid/use-return.ts'
import { useRowPageKeeper, type RowPageKeeper } from '../grid/use-row-page.tsx'
import type { TypedEarly } from '../grid/writing.ts'
import type { Locale, Translate } from '../messages.ts'
import type { CardAt } from '../routing/routing.ts'
import { OwnButton, ProposalStrip } from '../proposals/ProposalStrip.tsx'
import { useProposalCounts } from '../proposals/use-proposal-counts.ts'
import { StandingStrip } from '../standing/StandingStrip.tsx'
import { useStanding, useWrittenByRules } from '../standing/use-standing.ts'
import { LeftPanel } from '../texts/LeftPanel.tsx'
import { LeftStrip } from '../texts/LeftStrip.tsx'
import { doubtQuery, queryOf, sumOf } from '../texts/leftovers.ts'
import { useLeftovers } from '../texts/use-leftovers.ts'
import { ClockIcon } from '../ui/icons.tsx'
import { LoadError, Placeholder } from '../ui/parts.tsx'
import { labelText } from '../ui/show.ts'
import { filterFields } from './kept-query.ts'
import { createRowTap, type RowTap } from './row-tap.ts'
import { TableWindows, type WindowsOfTable } from './TableWindows.tsx'
import { useArrangement, type ArrangementOwner } from './use-arrangement.ts'
import { useDeletedRecords } from './use-deleted-records.tsx'
import { useKeptQuery } from './use-kept-query.ts'
import { useRowActs } from './use-row-acts.tsx'
import { useTableWrites } from './use-table-writes.ts'
import { useAskedAt, useWaitingMarks } from './use-waiting-marks.ts'
import { useTable, type LoadedTable, type TableClients, type TableOwner } from './use-table.ts'
import { WriteMissing, WriteScreen } from './WriteScreen.tsx'

export interface TableScreenProps {
  readonly t: Translate
  readonly locale: Locale
  readonly clients: TableClients
  readonly projectId: string
  /** Who is signed in here. */
  readonly person: string
  readonly viewId: string
  /** The section it is opened in; null: that is closed to them by now. */
  readonly moduleId: string | null
  /** Beside the table, by the address; null: none. */
  readonly card: CardAt | null
  /** It was closed to them while it was open: only a window that somebody has typed in is left of it. */
  readonly isGone: boolean
  /** What the section is for; null when its package does not say. */
  readonly description: string | null
  /** The rights of this person are others now: the menu is read again. */
  readonly onRights: TableOwner['onRights']
  readonly onOtherPerson: TableOwner['onOtherPerson']
  /** Of the project: which day it is there. */
  readonly timeZone: string
  readonly projectCode?: string | null
  /** The session is not that of the person whose page this is: shows them the page to sign in. */
  readonly onSignInAgain: () => void
}

const NO_ANSWER = { code: 'network_error', fields: [], retryAfterSeconds: null } as const

/**
 * The records of a project in a table: what it is drawn from and its rows both come from the server
 * (decision 0021, section 4). Which records they are, this page does not know.
 */
export function TableScreen(props: TableScreenProps): ReactElement {
  const { t, clients, projectId, viewId, isGone, description, person } = props
  const { onRights, onOtherPerson } = props
  const { desk } = clients
  const wasInRef = useRef<'reading' | 'writing' | null>(null)
  const looseRef = useRef<TypedEarly | null>(null)
  useLayoutEffect(
    () => (isGone ? undefined : desk.watchLoose(() => looseRef.current)),
    [desk, isGone],
  )
  const { isOver, isUnknown } = useSyncExternalStore(desk.subscribe, desk.seen)
  const [tap] = useState(createRowTap)
  const onOther = useCallback(() => {
    // Nor may anything stay that was read of the records this person writes into.
    desk.seen().stores?.of(projectId).forgetRead()
    onRights()
  }, [desk, projectId, onRights])
  const owner = { person, onRights: onOther, onOtherPerson }
  const { loaded, retry } = useTable(clients, owner, projectId, viewId, tap, desk.asking, desk.left)
  const pageKeeper = useRowPageKeeper(!isGone && !isOver && canStillAdd(loaded))
  /** The windows over it are drawn from that while it is read anew. */
  const [last, setLast] = useState<ReadyLoaded | null>(null)
  if (loaded.kind === 'ready' && loaded !== last) setLast(loaded)
  // Nothing that was read for the person before stays, not even while it is asked who this one is.
  if (loaded.kind === 'loading' && loaded.isOfOther === true && last !== null) setLast(null)
  /** Said once: the table may be read anew before the server has kept that they know, or without its having done so. */
  const [known, onKnown] = useState<string | null | undefined>(undefined)
  const [wasGone, setWasGone] = useState(isGone)
  if (isGone !== wasGone) {
    setWasGone(isGone)
    // Theirs again.
    if (!isGone) retry()
  }
  const onRenew = useCallback(() => {
    // As when an answer says that the table is another one (use-table.ts).
    onOther()
    retry()
  }, [onOther, retry])
  const onClosedEarly = useCallback(() => {
    wasInRef.current ??= 'reading'
  }, [])
  // Signed out in another tab: until the server has said who is here, nothing of it is shown.
  if (isOver) {
    if (isGone) return <></>
    return isUnknown ? (
      <LoadError t={t} error={NO_ANSWER} onRetry={desk.askAgain} />
    ) : (
      <Placeholder t={t} className="table-placeholder" />
    )
  }
  const inPlace = isGone ? null : loaded.kind === 'loading' ? (
    <Placeholder t={t} className="table-placeholder" />
  ) : loaded.kind === 'error' ? (
    // Closed meanwhile, or gone: the same answer as for a section that never was.
    loaded.error.code === 'not_found' ? (
      <AlertBox lines={[t('module_not_found')]} />
    ) : (
      <LoadError t={t} error={loaded.error} onRetry={retry} />
    )
  ) : null
  if (last === null) return <>{inPlace}</>
  return (
    <TableWindows
      {...props}
      view={last.view}
      isReading={loaded.kind === 'loading' && !isGone}
      isClosed={isGone || (loaded.kind === 'error' && CLOSED.has(loaded.error.code))}
      isUnread={loaded.kind === 'error'}
      {...{ onClosedEarly, onRenew }}
    >
      {(windows) =>
        loaded.kind === 'ready' && !isGone ? (
          <ReadyTable
            {...props}
            {...{ loaded, tap, wasInRef, looseRef, pageKeeper, windows, known, onKnown }}
            about={description}
          />
        ) : (
          inPlace
        )
      }
    </TableWindows>
  )
}

type ReadyLoaded = Extract<LoadedTable, { readonly kind: 'ready' }>
/** This person has the table no more. */
const CLOSED: ReadonlySet<ErrorCode> = new Set(['not_found', 'forbidden'])

/** They may add a row to it, or it is still to be read whether they may. */
function canStillAdd(loaded: LoadedTable): boolean {
  if (loaded.kind === 'loading') return loaded.isOfOther !== true
  return loaded.kind === 'ready' ? loaded.view.create !== undefined : !CLOSED.has(loaded.error.code)
}

interface ReadyTableProps extends TableScreenProps, Pick<ArrangementOwner, 'known' | 'onKnown'> {
  readonly about: string | null
  readonly loaded: ReadyLoaded
  readonly tap: RowTap
  /** The person was in the table when it was taken away to be read anew. */
  readonly wasInRef: WasInRef
  /** What was typed in it and is in no cell; also of the one before. */
  readonly looseRef: RefObject<TypedEarly | null>
  /** The page of a new row that is open over it: it comes back with the table. */
  readonly pageKeeper: RowPageKeeper
  /** Those somebody types a record in: they outlive this table. */
  readonly windows: WindowsOfTable
}

function ReadyTable(props: ReadyTableProps): ReactElement {
  const { t, locale, clients, projectId, person, about, loaded, onOtherPerson } = props
  const { timeZone, tap, wasInRef, looseRef, pageKeeper, onSignInAgain, windows } = props
  const { view, reader } = loaded
  const { query, place, isLost, onQuery, onPlace } = useKeptQuery(person, view)
  const { context, adding, change, added, outdated, onAdded, onOutdated, onWrites } = windows
  const saved = useMemo(() => [...view.saved, ...markChoices(view, context)], [view, context])
  const source = useMemo(() => reader.source(query), [reader, query])
  const fields = useMemo(() => filterFields(view), [view])
  const { design } = windows
  const drawn = useMemo(
    () => withMarked(view, design.added, design.moved),
    [view, design.added, design.moved],
  )
  const [clearings, setClearings] = useState(0)
  const onClear = (): void => {
    onQuery(cleared(query))
    setClearings((times) => times + 1)
  }
  const { records, views, desk } = clients
  const { known, onKnown } = props
  const { onSeen, ...kept } = useArrangement(views, {
    ...{ projectId, person, view, onOtherPerson, known, onKnown },
  })
  // Whoever has changed it here for everybody needs no telling.
  const reset = onSeen === null || design.hasArranged ? null : <ResetNote {...{ t, onSeen }} />
  const writing = useTableWrites({
    ...{ desk, projectId, view, context, timeZone, tap },
    ask: reader.cellOptions,
    isCardWritten: windows.isCardWritten,
  })
  const onFind =
    view.search === true
      ? (search: string): void => {
          onQuery({ ...cleared(query), search })
          setClearings((times) => times + 1)
        }
      : null
  const hasWindow = adding !== null
  const { kit, writes } = writing
  // Before anybody sees the table: whatever opens a window takes it.
  useLayoutEffect(() => {
    onWrites(writes)
    return () => {
      onWrites(null)
    }
  }, [onWrites, writes])
  const around = { context, records, projectId, person, view, writes, onOtherPerson, onSignInAgain }
  const run = useStanding({
    ...{ desk, projectId, person, view, added, onOtherPerson },
    ...{
      store: writes?.store,
      isWriting: tap.isWriting,
      isAdding: windows.isAnyOpen,
    },
  })
  const written = useWrittenByRules(desk, projectId)
  const { proposals } = windows
  const askedAt = useAskedAt(writes?.store)
  const waits = useProposalCounts(reader.proposals, added + outdated + proposals.decided + askedAt)
  const { card } = props
  useWaitingMarks({
    ...{ reader, tap, store: writes?.store, counts: waits, decided: proposals.decided },
    card: card?.type === view.recordType ? card.id : null,
  })
  const { left, hasFailed, readAgain } = useLeftovers(
    reader.leftovers,
    added + outdated + written,
    writes?.store,
  )
  const showLeft = (next: typeof query): void => {
    windows.onLeftOpen(false)
    onQuery(next)
    setClearings((times) => times + 1)
  }
  const rowActs = useRowActs({
    ...{ ...around, standing: run, onOutdated, changeOf: change.actOf },
    onUnsure: onAdded,
  })
  const bin = useDeletedRecords({
    ...{ ...around, timeZone },
    ask: reader.deleted,
    onReturned: (isGone) => {
      // They may be typing: every row stays where it is. Before that the list is read from the beginning.
      if (isGone) onOutdated()
      else onAdded()
    },
  })
  const newRow = useMemo<NewRowProps | null>(() => {
    // A window for it is another way, and there is only one.
    if (view.create === undefined || hasWindow) return null
    const name = labelText(view.create.label, locale, view.recordType)
    return { name, given: givenValues(view.columns, query) }
  }, [view, query, locale, hasWindow])
  const table = (
    <>
      {writing.hasFailed ? (
        <WriteMissing
          t={t}
          onRetry={() => {
            void desk.open()
          }}
        />
      ) : null}
      {change.note}
      {design.note}
      {rowActs.note}
      {bin.note}
      {windows.importing.note}
      {windows.exporting.note}
      {proposals.hasFailed ? (
        <p role="alert" className="table-note">
          {t('proposals_failed')}
        </p>
      ) : null}
      <WaitsNote {...{ t, locale, view }} canAdd={adding !== null} />
      {isLost ? (
        <p role="status" className="table-note">
          {t('filter_saved_lost')}
        </p>
      ) : null}
      <GridPanel
        {...{ t, locale, source, about, added, place, onPlace }}
        view={drawn}
        onDesign={design.open}
        {...{ leadTo: design.leadTo, onLed: design.onLed }}
        // Either is read again where it stands: nothing on screen moves.
        written={written + outdated + proposals.decided}
        rowActs={rowActs.acts}
        beside={
          <>
            {bin.button}
            {windows.importing.button}
            {windows.exporting.button(query)}
            <OwnButton
              {...{ t, locale }}
              counts={waits}
              onOpen={() => {
                proposals.open('own')
              }}
            />
          </>
        }
        {...{ ...kept, wasInRef, looseRef, pageKeeper, newRow }}
        card={windows.card}
        onArranged={windows.onArranged}
        notice={
          <>
            {reset}
            {run === null ? null : (
              <StandingStrip {...{ t, locale, run }} appliesTo={view.appliesTo ?? NO_TYPES} />
            )}
            <ProposalStrip
              {...{ t, locale, view }}
              counts={waits}
              onOpen={() => {
                proposals.open('decide')
              }}
            />
            <LeftStrip
              {...{ t, locale, view }}
              sum={sumOf(left)}
              shown={query.left ?? null}
              onOpen={() => {
                // Cells were put right since it was read.
                readAgain()
                windows.onLeftOpen(true)
              }}
              onShowAll={onClear}
            />
          </>
        }
        writes={writes ?? undefined}
        isWriteComing={writing.isComing}
        onFind={onFind}
        isCovered={windows.isTargetOpen}
        sort={query.sort}
        onSort={(path) => {
          onQuery({ ...query, sort: nextSort(query.sort, path) })
        }}
        onClear={isNarrowed(query) ? onClear : null}
        tools={
          <FilterBar
            {...{ context, fields, query, onQuery, onClear, clearings }}
            hasSearch={view.search === true}
            saved={saved}
            ask={reader.options}
          />
        }
        {...(adding === null ? {} : { actions: adding.action, start: adding.start })}
      />
      {rowActs.window}
      {bin.window}
      {windows.isLeftOpen ? (
        <LeftPanel
          {...{ t, locale, view, left, hasFailed }}
          binding={windows.binding}
          onRetry={readAgain}
          onShow={(group) => {
            showLeft(queryOf(view, group, query.sort))
          }}
          onShowDoubtful={() => {
            showLeft(doubtQuery(query.sort))
          }}
          onClose={() => {
            windows.onLeftOpen(false)
          }}
        />
      ) : null}
    </>
  )
  // The same element with and without: what is typed in the table must not begin anew.
  return (
    <WriteScreen {...{ t, locale, kit, writes, looseRef, onSignInAgain, onOtherPerson }}>
      <OpenRecord value={windows.openTarget}>{table}</OpenRecord>
    </WriteScreen>
  )
}

/** What somebody has just added, and those they have moved for everybody, are told from the others. */
function withMarked(
  view: TableView,
  added: readonly string[],
  moved: readonly string[],
): TableView {
  const isMarked = ({ path }: { readonly path: string }): boolean =>
    added.includes(path) || moved.includes(path)
  if (!view.columns.some(isMarked)) return view
  const columns = view.columns.map((column) =>
    isMarked(column) ? { ...column, isAdded: true as const } : column,
  )
  return { ...view, columns }
}

const NO_TYPES: NonNullable<TableView['appliesTo']> = []

const WAITS = {
  steps: 'table_waits_steps',
  computed: 'table_waits_computed',
  rules: 'table_waits_rules',
  standing: 'table_waits_standing',
} as const

/**
 * Why the rows are not yet what the table is for. Over it whether it has rows or not: a list that is
 * not sorted out would be taken for one that is.
 */
function WaitsNote({
  t,
  locale,
  view: { waits, fills, appliesTo = [] },
  canAdd,
}: Pick<TableScreenProps, 't' | 'locale'> & {
  readonly view: TableView
  /** Something can be added here, and is to be told what becomes of it. */
  readonly canAdd: boolean
}): ReactElement | null {
  // Whoever puts the rules to the records that stand is told how many wait for it (standing/).
  if (waits === null || (waits === 'standing' && fills === true)) return null
  const names = appliesTo.map((label) => labelText(label, locale, '')).filter((name) => name !== '')
  return (
    <div role="note" className="table-note">
      <ClockIcon />
      <div>
        <p>{t(WAITS[waits])}</p>
        {waits === 'rules' && canAdd ? <p>{t('table_rules_kept')}</p> : null}
        {names.length === 0 ? null : (
          <p>{t('table_applies_to', { names: names.join(t('list_separator')) })}</p>
        )}
      </div>
    </div>
  )
}
