import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import type { TableView } from '../api/views-client.ts'
import { createCardWriting, savedInCards } from '../card/card-writing.ts'
import { createCardReader, type CardReader } from '../card/card-reader.ts'
import type { CardDesigning, CardPanel, CardPanelProps } from '../card/CardPanel.tsx'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import type { KnownRow, RowCard } from '../grid/row-card.ts'
import type { Label } from '../grid/types.ts'
import type { ShownInCard } from '../grid/writing.ts'
import type { Locale, Translate } from '../messages.ts'
import type { CardAt } from '../routing/routing.ts'
import { labelText } from '../ui/show.ts'
import { useLate } from '../ui/use-late.ts'
import { useCardPlace } from './use-card-place.ts'
import { useFullCard } from './use-full-card.ts'
import type { TableClients } from './use-table.ts'
import { useLatest } from './window-lock.ts'

export interface TableCardOptions {
  readonly t: Translate
  readonly locale: Locale
  /** Of the project. */
  readonly timeZone: string
  readonly clients: TableClients
  readonly projectId: string
  readonly moduleId: string | null
  readonly person: string
  readonly view: TableView
  /** Of the address. */
  readonly card: CardAt | null
  /** The table is being read anew: the card stays, and nothing that was read in it. */
  readonly isReading: boolean
  /** The table is not there, or this page is another person's: nor is the card. */
  readonly isAway: boolean
  /** Another number: the person has added, changed or deleted records here in a window. */
  readonly acted: number
  /** Reads the table anew. It keeps its identity, as the next two. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  /** What the table writes with: the card writes into the same queue. Null: nobody writes here, or not yet. */
  readonly writes?: CellWrites | null
  readonly kit?: WriteKit | null
  /** "Değiştir" on the card. */
  readonly changeOf?: CardPanelProps['changeOf']
  /** Arranging the card for everybody; null: nobody does. */
  readonly design?: CardDesigning | null
  /** A record the table has is there no more for this person. */
  readonly onGone: () => void
}

export interface TableCard {
  /** For the table. */
  readonly beside: RowCard
  readonly panel: ReactElement | null
  /** A card with a value this person may change has been open here: the queue is needed, whatever the table takes. */
  readonly isWritten: boolean
  /** Another number: something was saved in a card, and the rows of the table may show others now. */
  readonly saved: number
}

const NEVER = (): (() => void) => () => undefined
const GENERAL = 'general'
const HISTORY = 'history'
const loadPanel = (): Promise<typeof CardPanel> =>
  import('../card/CardPanel.tsx').then((loaded) => loaded.CardPanel)

const nameOf = ({ type, id }: CardAt): string => `${type} ${id}`
/** What the records are called, as this reading of the table has told it: nothing of an earlier one stays. */
interface Names {
  readonly of: CardReader | null
  readonly byRecord: ReadonlyMap<string, string>
}
const NO_TYPES: ReadonlyMap<string, Label> = new Map()
const NO_NAMES: Names = { of: null, byRecord: new Map() }

/** The card beside a table (decision 0032, sections 3 and 4): where it is, what it reads with, and what it knows of its row. */
export function useTableCard(options: TableCardOptions): TableCard {
  const { t, locale, timeZone, clients, projectId, moduleId, person, view, card } = options
  const { isReading, isAway, acted, onRenew, onOtherPerson, onGone } = options
  const { records, desk } = clients
  const place = useCardPlace({
    ...{ projectId, moduleId: moduleId ?? '', viewId: view.id, person, card },
  })
  const { at, from, isLinked, open, follow, openLinked, back, close, hrefOf } = place
  const isFull = useFullCard()
  const [tab, setTab] = useState(GENERAL)
  const [known, setKnown] = useState<KnownRow | null>(null)

  // One for each reading of the table: with another one everything is read again (card/use-card.ts).
  const reader = useMemo(
    () =>
      isReading
        ? null
        : createCardReader({
            ...{ records, projectId, person, stamp: view.stamp, lane: desk.asking },
            onOutdated: onRenew,
            onOtherPerson: () => {
              void onOtherPerson()
            },
          }),
    [records, projectId, person, view, desk, isReading, onRenew, onOtherPerson],
  )

  const { writes = null, kit = null } = options
  const store = writes?.store
  const writing = useMemo(
    () =>
      store === undefined || kit === null || reader === null
        ? null
        : createCardWriting({ kit, store, reader, table: view.id, timeZone, t, locale }),
    [store, kit, reader, view.id, timeZone, t, locale],
  )
  useEffect(
    () => () => {
      writing?.stop()
    },
    [writing],
  )
  const [isWritten, setIsWritten] = useState(false)
  const onWritable = useCallback(() => {
    setIsWritten(true)
  }, [])
  const saved = useSavedInCards(store, view.id)

  /** Another number for each time whoever opens it goes on in the card; 0: they go on in the table. */
  const [focus, setFocus] = useState(0)
  const led = useRef(0)
  /** They have gone on while the card was on its way for the first time. */
  const [hasGoneOn, setHasGoneOn] = useState(false)
  /** It was opened with a press, and not by the address. */
  const isPressed = useRef(false)
  const isHere = at !== null && !isAway
  const [wasHere, setWasHere] = useState(isHere)
  if (isHere !== wasHere) {
    setWasHere(isHere)
    // It may come again without a press, as with the forward button.
    if (!isHere) setFocus(0)
  }
  const { part: Panel, hasFailed } = useLate(
    loadPanel,
    { isNear: !isReading, isWanted: isHere && !hasGoneOn },
    () => {
      setHasGoneOn(true)
      // It must not take the focus any more, and over the whole screen it would: then it does not come at all.
      setFocus(0)
      if (isFull && isPressed.current) close()
    },
  )

  const latest = useLatest({ at, isLinked, known, reader, type: view.recordType })
  const onOpen = useCallback<RowCard['onOpen']>(
    ({ id }, isHistory, isLed) => {
      if (latest.current.at === null) setTab(GENERAL)
      if (isHistory) setTab(HISTORY)
      if (isLed) led.current += 1
      setFocus(isLed ? led.current : 0)
      isPressed.current = true
      setHasGoneOn(false)
      open({ type: latest.current.type, id })
    },
    [latest, open],
  )
  const onRow = useCallback<RowCard['onRow']>(
    ({ id }, isAgain) => {
      // A value is written into the row while a record it is linked to is looked at.
      if (isAgain && latest.current.isLinked) return
      follow({ type: latest.current.type, id })
    },
    [latest, follow],
  )
  /** A value that was not saved, on its way to be shown. */
  const [aim, setAim] = useState<ShownInCard | null>(null)
  const onAimed = useCallback(() => {
    setAim(null)
  }, [])
  const onShow = useCallback<RowCard['onShow']>(
    (shown) => {
      isPressed.current = true
      setHasGoneOn(false)
      setAim(shown)
      open({ type: shown.type, id: shown.record })
    },
    [open],
  )
  const [types, setTypes] = useState<ReadonlyMap<string, Label>>(NO_TYPES)
  const onTyped = useCallback((type: string, label: Label) => {
    setTypes((all) => (all.get(type) === label ? all : new Map(all).set(type, label)))
  }, [])
  const typeName = useCallback<RowCard['typeName']>(
    (type) => {
      const label = types.get(type)
      return label === undefined ? null : labelText(label, locale, '')
    },
    [types, locale],
  )
  const record = isHere ? at.id : null
  const isBeside = isHere && !isFull && Panel !== null
  const beside = useMemo<RowCard>(
    () => ({ record, isLinked, isBeside, onOpen, onRow, onKnown: setKnown, onShow, typeName }),
    [record, isLinked, isBeside, onOpen, onRow, onShow, typeName],
  )

  const [names, setNames] = useState(NO_NAMES)
  const onNamed = useCallback(
    (name: string) => {
      const { at: now, reader: own } = latest.current
      if (now === null) return
      setNames(({ of, byRecord }) => ({
        of: own,
        byRecord: new Map(of === own ? byRecord : []).set(nameOf(now), name),
      }))
    },
    [latest],
  )
  const isKnown = useRef(false)
  useLayoutEffect(() => {
    isKnown.current = known !== null && known.id === at?.id && !known.isGone
  })
  const onMissing = useCallback(() => {
    // One the table does not have is none of its business: it would be read for nothing.
    if (isKnown.current) onGone()
  }, [onGone])

  // Said over the table, which is all there is.
  if (hasFailed && !isAway && Panel === null)
    return {
      ...{ beside, isWritten, saved },
      panel: (
        <p role="alert" className="table-note">
          {t('grid_card_failed')}
        </p>
      ),
    }
  if (!isHere || Panel === null) return { beside, isWritten, saved, panel: null }
  const row = known?.id === at.id ? known : null
  // What the table says of its row is read again here: that it is deleted, and that this was undone.
  const turn = acted + (row?.isGone === true ? 1 : 0)
  const own = isLinked ? null : row
  const label = from === null || names.of !== reader ? undefined : names.byRecord.get(nameOf(from))
  return {
    ...{ beside, isWritten, saved },
    panel: (
      <Panel
        {...{
          t,
          locale,
          timeZone,
          at,
          reader,
          tab,
          isFull,
          focus,
          hrefOf,
          onNamed,
          writing,
          onWritable,
          ...{ aim, onAimed, onTyped, design: options.design ?? null },
          ...{ changeOf: options.changeOf ?? null },
        }}
        acted={turn}
        onTab={setTab}
        back={from === null ? null : { label: label ?? '', onBack: back }}
        // Until the table has told of the next row, those of the one before: the button they press must not go.
        steps={isLinked ? null : known}
        restoring={own === null ? null : restoringOf(own, isFull ? close : null)}
        version={row?.version ?? null}
        isSaving={row?.isSaving === true}
        onOpen={openLinked}
        onGone={onMissing}
        onClose={close}
      />
    ),
  }
}

/** Goes on with everything that is saved in a card: written, undone or done again; also when the card has gone by then. */
function useSavedInCards(store: CellWrites['store'] | undefined, table: string): number {
  const last = useSyncExternalStore(store?.subscribe ?? NEVER, () => savedInCards(store, table))
  const [told, setTold] = useState({ store, last, times: 0 })
  if (told.store !== store || told.last !== last) {
    const isNew = told.store === store && last !== ''
    setTold({ store, last, times: told.times + (isNew ? 1 : 0) })
  }
  return told.times
}

/** `onWritten`: the card lies over the table, in which the value is written and can be taken back. */
function restoringOf(
  { restoring }: KnownRow,
  onWritten: (() => void) | null,
): CardPanelProps['restoring'] {
  if (restoring === null || onWritten === null) return restoring
  return {
    use: restoring.use,
    write: (past) => {
      restoring.write(past)
      onWritten()
    },
  }
}
