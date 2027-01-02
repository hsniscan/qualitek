import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import { OpenWaiting } from '../grid/marks/open-waiting.ts'
import type { RowCard } from '../grid/row-card.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { Locale, Translate } from '../messages.ts'
import type { CardAt } from '../routing/routing.ts'
import { useBinding, type BindOffer } from './use-binding.tsx'
import { useCardDesign } from './use-card-design.tsx'
import { useDesignPanel, type TableDesigner } from './use-design-panel.tsx'
import { useAddRecord, type AddRecord, type OpenedRecord } from './use-add-record.tsx'
import { useExport, type ExportOffer } from './use-export.tsx'
import { useImport, type ImportOffer } from './use-import.tsx'
import { useOpenTarget, type OpenTarget } from './use-open-target.tsx'
import { useProposals, type ProposalsOffer } from './use-proposals.tsx'
import { useRecordChange, type RecordChange } from './use-record-change.tsx'
import { useTableCard } from './use-table-card.tsx'
import type { TableClients } from './use-table.ts'
import { useLatest, useWhenRead } from './window-lock.ts'

export interface TableWindowsProps {
  readonly t: Translate
  readonly locale: Locale
  readonly clients: TableClients
  readonly projectId: string
  /** As in TableScreenProps. */
  readonly moduleId: string | null
  readonly card: CardAt | null
  readonly person: string
  /** The table as it was read last. */
  readonly view: TableView
  /** It is being read anew: its rows are gone. */
  readonly isReading: boolean
  /** The server has said that this person has it no more. */
  readonly isClosed: boolean
  /** It could not be read, for whichever reason. */
  readonly isUnread: boolean
  /** Of the project. */
  readonly timeZone: string
  /** What people call the project; left out or null: it has no number. */
  readonly projectCode?: string | null
  /** Reads the table anew: something was changed in it for everybody. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  /** One was closed while there was no table to go back to. */
  readonly onClosedEarly: () => void
  /** The table, or what stands in its place, with what opens the windows. */
  readonly children: (windows: WindowsOfTable) => ReactNode
}

/** What the table needs of the windows, and tells them. */
export interface WindowsOfTable {
  readonly context: CellContext
  /** Null: this person adds none in a window. */
  readonly adding: AddRecord | null
  readonly change: Pick<RecordChange, 'actOf' | 'note'>
  /** Records from a file. */
  readonly importing: Pick<ImportOffer, 'button' | 'note'>
  /** The records as a file. */
  readonly exporting: Pick<ExportOffer, 'button' | 'note'>
  /** The list of what an upload left behind is open. */
  readonly isLeftOpen: boolean
  readonly onLeftOpen: (isOpen: boolean) => void
  /** Linking a text of that list on all its records; its window stands in the place of the list. */
  readonly binding: BindOffer
  /** Values that wait for a yes. */
  readonly proposals: ProposalsOffer
  readonly openTarget: OpenTarget['open']
  /** Changing the table itself, for everybody in the project. */
  readonly design: Omit<TableDesigner, 'window'>
  /** The card beside it: no window, for the table goes on being used. */
  readonly card: RowCard
  /** Values are changed in it: the queue is there, also where nobody writes into the table. */
  readonly isCardWritten: boolean
  readonly isTargetOpen: boolean
  readonly isAnyOpen: boolean
  /** Other numbers: rows were added, or are older than what the server has said. */
  readonly added: number
  readonly outdated: number
  readonly onAdded: () => void
  readonly onOutdated: () => void
  /** What the table writes with, as soon as it does; null: it does no more. */
  readonly onWrites: (writes: CellWrites | null) => void
  /** How the person has the table on their screen by now. It draws nothing anew, and keeps its identity. */
  readonly onArranged: (arrangement: Arrangement) => void
}

const NEVER = (): (() => void) => () => undefined

/**
 * The windows somebody types a record in: over the table, and not in it. When the rights or the definition change the
 * table is taken away and read anew (use-table.ts); a window that is open stays with what was typed in it (decision
 * 0031, section 6). It goes with the page, or when the person closes it.
 */
export function TableWindows(props: TableWindowsProps): ReactElement {
  const { t, locale, clients, projectId, person, view, isReading, isClosed, children } = props
  const { onOtherPerson, onSignInAgain, onClosedEarly, timeZone, onRenew } = props
  const { records, desk } = clients
  const { kit } = useSyncExternalStore(desk.subscribe, desk.seen)
  const [writes, setWrites] = useState<CellWrites | null>(null)
  const [added, onAdded] = useCount()
  const [outdated, onOutdated] = useCount()
  const [gone, onGone] = useCount()
  const whenRead = useWhenRead(isReading)
  const table = useMemo(() => ({ view, isClosed, whenRead }), [view, isClosed, whenRead])
  const context = useMemo<CellContext>(
    () => ({ t, locale, lists: view.lists, doubts: view.doubts }),
    [t, locale, view.lists, view.doubts],
  )
  const { id } = view
  const onOpened = useCallback(
    (record: OpenedRecord) => {
      desk
        .seen()
        .stores?.of(projectId)
        .added({ ...record, view: id })
    },
    [desk, projectId, id],
  )
  const adding = useAddRecord({ t, locale, records, projectId, person, table, onOpened }, onAdded)
  const target = useOpenTarget({
    ...{ records, projectId, person, table, context, writes, lane: desk.asking },
  })
  const change = useRecordChange({
    ...{ context, records, projectId, person, table, writes },
    ...{ onOtherPerson, onSignInAgain, onOutdated },
  })
  const { onArranged, arrangedNow } = useArrangedNow(view)
  const { window: designPanel, ...design } = useDesignPanel({
    ...{ context, views: clients.views, projectId, person, table, timeZone, arrangedNow },
    ...{ onRenew, onOtherPerson },
  })
  const cardDesign = useCardDesign({
    ...{ context, cards: clients.views.cards, projectId, person, table, timeZone },
    ...{ isCardOpen: props.card !== null, onRenew, onOtherPerson },
  })
  // As the table (WriteScreen.tsx): the session is somebody else's.
  const store = writes?.store
  const halted = useSyncExternalStore(store?.subscribe ?? NEVER, () => store?.seen().halted ?? null)
  const card = useTableCard({
    ...{ t, locale, timeZone, clients, projectId, person, view, isReading, onRenew, onOtherPerson },
    ...{ moduleId: props.moduleId, card: props.card, acted: added + outdated, onGone },
    ...{ writes, kit, design: cardDesign.offer, changeOf: change.onCard },
    isAway: isClosed || props.isUnread || halted === 'person_changed',
  })
  const [isLeftOpen, onLeftOpen] = useState(false)
  const proposals = useProposals({
    ...{ context, records, lane: desk.asking, projectId, person, timeZone, view, writes },
    ...{ onWritten: onOutdated, onRenew, onOtherPerson, onSignInAgain },
  })
  const importing = useImport({
    ...{ t, locale, records, projectId, person, view, timeZone },
    onWritten: onAdded,
    onTexts: () => {
      onLeftOpen(true)
    },
    onProposals: () => {
      proposals.offer.open('own')
    },
  })
  const exporting = useExport({
    ...{ t, locale, records, views: clients.views, projectId, view, timeZone, arrangedNow },
    projectCode: props.projectCode ?? null,
  })
  const binding = useBinding({
    ...{ context, records, lane: desk.asking, projectId, person, view, writes },
    ...{ isNear: isLeftOpen, onWritten: onOutdated, onRenew, onOtherPerson, onSignInAgain },
  })
  const isAnyOpen =
    (importing.window ??
      exporting.window ??
      proposals.window ??
      binding.window ??
      adding.window ??
      target.window ??
      change.window ??
      designPanel ??
      cardDesign.window) !== null
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !isAnyOpen && isReading) onClosedEarly()
    wasOpen.current = isAnyOpen
  }, [isAnyOpen, isReading, onClosedEarly])
  const openProposals = useLatest(proposals.offer.open)
  const onWaiting = useCallback(() => {
    openProposals.current('decide')
  }, [openProposals])
  return (
    <OpenWaiting value={onWaiting}>
      {children({
        ...{ context, added, onAdded, onOutdated, onWrites: setWrites, change },
        // Of a record that is there no more the row goes, too.
        ...{
          outdated: outdated + gone + card.saved,
          card: card.beside,
          isCardWritten: card.isWritten,
        },
        ...{ adding: adding.offer, openTarget: target.open, isTargetOpen: target.window !== null },
        ...{ isAnyOpen, design, onArranged, importing, exporting },
        ...{
          isLeftOpen: isLeftOpen && binding.window === null,
          onLeftOpen,
          binding: binding.offer,
          proposals: proposals.offer,
        },
      })}
      {card.panel}
      {halted === 'person_changed' ? null : (
        <>
          {importing.window}
          {exporting.window}
          {binding.window}
          {proposals.window}
          {adding.window}
          {target.window}
          {change.opening}
          {change.window}
          {designPanel}
          {cardDesign.window}
        </>
      )}
    </OpenWaiting>
  )
}

/** Of a table that was read anew it is what came with it, until the table says otherwise. */
function useArrangedNow(view: TableView): {
  readonly onArranged: (arrangement: Arrangement) => void
  readonly arrangedNow: () => Arrangement
} {
  const latest = useLatest(view)
  const told = useRef<{ readonly of: TableView; readonly arrangement: Arrangement } | null>(null)
  const onArranged = useCallback(
    (arrangement: Arrangement) => {
      told.current = { of: latest.current, arrangement }
    },
    [latest],
  )
  const arrangedNow = useCallback(() => {
    const last = told.current
    return last?.of === latest.current ? last.arrangement : latest.current.arrangement
  }, [latest])
  return { onArranged, arrangedNow }
}

function useCount(): readonly [number, () => void] {
  const [count, setCount] = useState(0)
  const more = useCallback(() => {
    setCount((times) => times + 1)
  }, [])
  return [count, more]
}
