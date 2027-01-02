import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Restoring } from '../grid/history/HistoryBody.tsx'
import { OpenHistory } from '../grid/row-history.ts'
import type { Label } from '../grid/types.ts'
import type { CardLayout } from '../api/card-schemas.ts'
import type { GridRow } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { ShownInCard } from '../grid/writing.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { writtenColumns } from './card-columns.ts'
import { nameByLinks, openTab, unmetWithout } from './card-lines.ts'
import type { CardAt, CardReader } from './card-reader.ts'
import { CardContent, CardProblem } from './CardContent.tsx'
import { CardHead, type CardHeadProps } from './CardHead.tsx'
import { foldedName, useFoldedBoxes } from './folded-boxes.ts'
import { useAim } from './use-aim.ts'
import { CardShell } from './CardShell.tsx'
import type { CardKit } from './kit.ts'
import { cardText } from './messages-card.ts'
import type { CardWriting } from './card-writing.ts'
import type { Way } from '../grid/write/steps.ts'
import { useCardHand, type CardHand } from './use-card-hand.ts'
import { useCard, type CardNow } from './use-card.ts'
import { useFollowed } from './use-followed.ts'
import { useStandingTab, type NewTab } from './use-standing-tab.ts'
import '../styles/record-card.css'

/** Arranging the card for everybody, and what became of it last (modules/use-card-design.tsx). */
export interface CardDesigning {
  /** `label`: what a record of the type is called. */
  readonly onOpen: (type: string, label: Label) => void
  /** The type whose cards `strip`, `said` and `newTab` are about; null: any. */
  readonly of: string | null
  readonly strip: ReactNode
  /** The same for a screen reader. */
  readonly said: string
  /** The tab that was made; null: none. */
  readonly newTab: NewTab | null
}

export interface CardPanelProps extends Pick<CardHeadProps, 'back' | 'steps' | 'onClose'> {
  readonly t: Translate
  readonly locale: Locale
  /** Of the project. */
  readonly timeZone: string
  readonly at: CardAt
  /** Null: the table is being read again. The card stays, without anything that was read. */
  readonly reader: CardReader | null
  /** The chosen tab; where the card of the record has none like it the first one is open, and this is not told. */
  readonly tab: string
  readonly onTab: (id: string) => void
  /** It has the whole screen, and the focus stays in it. */
  readonly isFull: boolean
  /** Another number each time the title is to take the focus; 0: the focus stays where it is. */
  readonly focus?: number
  /** Another number each time the person has done something to the records beside the card: it is read again. */
  readonly acted?: number
  /** Another record in this card. */
  readonly onOpen: (at: CardAt) => void
  /** The address of a card, from the root of the site. */
  readonly hrefOf: (at: CardAt) => string
  /** By the table, which then has them in its cell. Null: not a row of it, or nobody writes there; the card does it itself. */
  readonly restoring: Restoring | null
  /** Of the record as the table knows it: a later one, and the card is read again. Null: it has no such row. */
  readonly version: number | null
  /** Something of the row is still on its way to the server. */
  readonly isSaving: boolean
  /** What the record that was read is called. It must keep its identity. */
  readonly onNamed: (key: string) => void
  /** The queue its values are written into; null: not there yet, or nobody writes before this table. */
  readonly writing?: CardWriting | null
  /** "Değiştir" of a record with its card open (modules/use-record-change.tsx). */
  readonly changeOf?:
    ((row: GridRow, writes: CellWrites, layout: CardLayout) => (() => void) | null) | null
  /** The card has a value this person may change. It must keep its identity. */
  readonly onWritable?: (() => void) | undefined
  /** A value to be shown on the card of its record, with the focus on it; `onAimed` is told when it was. */
  readonly aim?: ShownInCard | null
  readonly onAimed?: () => void
  /** What the records of its type are called. */
  readonly onTyped?: ((type: string, label: Label) => void) | undefined
  readonly design?: CardDesigning | null
  /** There is no such record for this person. It too. */
  readonly onGone?: () => void
}

/** The tab of every card that has a history (cards/). */
const HISTORY = 'history'
const NEVER = (): (() => void) => () => undefined
const NO_TURN = (): number => 0
const NOTHING = (): void => undefined
const NO_WAY = (): null => null

/** All that is known of one record, in tabs beside the table (decision 0032). */
export function CardPanel(props: CardPanelProps): ReactElement | null {
  const {
    t,
    locale,
    at,
    reader,
    version,
    isFull,
    focus = 0,
    hrefOf,
    onOpen,
    onNamed,
    onGone,
    writing = null,
    onWritable,
  } = props
  const store = writing?.store
  // Written here or in the table: either way the card is read again.
  const known = useSyncExternalStore(
    store?.subscribe ?? NEVER,
    () => writing?.versionOf(at) ?? null,
  )
  const newest = known === null ? version : Math.max(known, version ?? 0)
  const read = useCard(reader, at, newest, props.acted, store?.turn ?? NO_TURN)
  const { layout, problem } = read
  const tab = layout === null ? undefined : openTab(layout, props.tab)
  const { design = null } = props
  /** Of these cards, and not of those of another type that are followed to from them. */
  const arranged = design !== null && (design.of ?? at.type) === at.type ? design : null
  useStandingTab(layout, props.tab, arranged?.newTab ?? null, props.onTab, locale)
  const scrollRef = useRef<HTMLDivElement>(null)
  const { cells, hand, record, held } = useCardHand({
    ...{ writing, layout, turn: read.asked, tab: tab?.id ?? '', panelRef: scrollRef },
    read: read.record,
  })
  const unmet = unmetWithout(read.unmet, held)
  const now = { ...read, unmet, record: record === null ? null : { ...record, unmet } }
  const isWritable = useMemo(() => layout !== null && writtenColumns(layout).length > 0, [layout])
  useEffect(() => {
    if (isWritable) onWritable?.()
  }, [isWritable, onWritable])
  const { onTyped } = props
  useEffect(() => {
    if (layout !== null) onTyped?.(layout.type, layout.label)
  }, [layout, onTyped])
  const folded = useFoldedBoxes(
    reader === null || layout === null
      ? null
      : foldedName(reader.person, reader.projectId, layout.type),
  )
  const aimed = useAim({ ...props, cells, hand, layout, folded, openTab: tab?.id }, scrollRef)
  const { onGoTo, isMissed } = aimed
  const restoring = useMemo(
    () => restoringIn(props.restoring, hand, onGoTo),
    [props.restoring, hand, onGoTo],
  )
  const own = read.record
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const title = titleOf(now, locale)

  useEffect(() => {
    if (own !== null && title !== '') onNamed(title)
  }, [own, title, onNamed])
  const isGone = problem === 'gone'
  useEffect(() => {
    if (isGone) onGone?.()
  }, [isGone, onGone])

  useLayoutEffect(() => {
    if (isFull || focus > 0) titleRef.current?.focus()
  }, [isFull, focus])

  const onFollowed = useFollowed(at, titleRef, scrollRef)
  const { onBack } = props.back ?? {}
  const back =
    props.back === null || onBack === undefined
      ? null
      : {
          label: props.back.label,
          onBack: () => {
            onFollowed()
            onBack()
          },
        }

  const kit = useMemo<CardKit>(
    () => ({
      context: { t, locale, lists: layout?.lists ?? {}, doubts: layout?.doubts },
      say: (key, params) => cardText(locale, key, params),
      ...{ hrefOf, hand, folded },
      onOpen: (to) => {
        onFollowed()
        onOpen(to)
      },
    }),
    [t, locale, layout, hrefOf, onOpen, onFollowed, hand, folded],
  )

  const { onTab } = props
  const hasHistory = layout?.tabs.some(({ id }) => id === HISTORY) === true
  /** From the sheet of a value; null: the card has none to open. */
  const onHistory = useMemo(
    () =>
      hasHistory
        ? () => {
            onTab(HISTORY)
          }
        : null,
    [hasHistory, onTab],
  )

  const onStep = (way: Way): void => {
    if (cells?.step(way) === 'box_open') hand?.onHint(null, 'box_open')
  }
  const savedNames = [...(hand?.saved ?? [])].map((path) =>
    labelText(cells?.columns.find((one) => one.path === path)?.name ?? {}, locale, ''),
  )

  // Nothing on it is for this person.
  if (problem === 'other') return null
  const change =
    hand === null || layout === null || problem !== null
      ? null
      : (props.changeOf?.(hand.cells.over(hand.row)?.row ?? hand.row, hand.cells, layout) ?? null)
  return (
    <CardShell {...{ isFull, titleId }} onClose={props.onClose} onStep={onStep}>
      <CardHead
        {...{ kit, titleId, titleRef, layout, record, back }}
        title={problem === null ? title : typeName(now, locale)}
        address={new URL(hrefOf(at), window.location.origin).href}
        steps={props.steps}
        onDesign={
          design === null || layout?.design !== true || problem !== null
            ? null
            : () => {
                hand?.onLeave()
                design.onOpen(layout.type, layout.label)
              }
        }
        onChange={
          change === null
            ? null
            : () => {
                // What is in an open box is written first.
                hand?.onLeave()
                change()
              }
        }
        onClose={props.onClose}
      />
      {problem === null ? (
        <OpenHistory value={onHistory}>
          <CardContent
            {...props}
            {...{ kit, now, tab, scrollRef, held, restoring, isMissed }}
            strip={arranged?.strip ?? null}
            version={newest}
            isSaving={props.isSaving || isOnWay(hand)}
          />
        </OpenHistory>
      ) : (
        <CardProblem
          {...{ kit, problem }}
          onRetry={() => {
            // Its button goes with the press.
            titleRef.current?.focus()
            now.onRetry()
          }}
        />
      )}
      <p role="status" className="visually-hidden">
        {savedNames.length === 0
          ? ''
          : cardText(locale, 'said_saved', { names: savedNames.join(t('list_separator')) })}
      </p>
      <p role="status" className="visually-hidden">
        {arranged?.said ?? ''}
      </p>
      {isFull && cells !== null ? (
        <div className="record-foot">
          <cells.WriteStatus
            {...{ context: kit.context, writes: cells, onStep }}
            active={null}
            hint={null}
            isListOpen={false}
            // The list is under the table, which the card lies over.
            onList={props.onClose}
            // It is told of by the line under the table.
            onOutdated={NOTHING}
            onGoTo={null}
            isMarkAside={false}
            wayTo={NO_WAY}
            isInCard
          />
        </div>
      ) : null}
    </CardShell>
  )
}

/** Something that was typed in it, on this card or in the table, has not come to its end. */
const isOnWay = (hand: CardHand | null): boolean =>
  hand !== null &&
  [...(hand.cells.over(hand.row)?.cells.values() ?? [])].some(
    ({ look }) => look === 'saving' || look === 'waiting',
  )

/** Where the table cannot write it, the card does: of a linked record, of one no filter lets in, of a field without a column. */
function restoringIn(
  table: Restoring | null,
  hand: CardHand | null,
  onGoTo: (path: string) => void,
): Restoring | null {
  if (hand === null) return table
  const { cells, row } = hand
  return {
    use: (past) => table?.use(past) ?? cells.restorable(row, past),
    write: (past) => {
      if (table?.use(past) != null) {
        table.write(past)
        return
      }
      const path = cells.restore(row, past)
      if (path !== null) onGoTo(path)
    },
  }
}

const typeName = ({ layout }: CardNow, locale: Locale): string =>
  labelText(layout?.label ?? {}, locale, cardText(locale, 'card'))

/** Of a type without a number the name of the type, and what the record belongs to. */
function titleOf(now: CardNow, locale: Locale): string {
  const { layout, record } = now
  if (layout === null || record === null) return ''
  if (record.key !== null && record.key !== '') return record.key
  const by = nameByLinks(layout, record)
  const type = typeName(now, locale)
  return by === null ? type : `${type} · ${by}`
}
