import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import type { Restoring } from '../grid/history/HistoryBody.tsx'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { writtenColumns } from './card-columns.ts'
import { nameByLinks, openTab, unmetWithout } from './card-lines.ts'
import type { CardAt, CardReader } from './card-reader.ts'
import { CardContent, CardProblem } from './CardContent.tsx'
import { CardHead, type CardHeadProps } from './CardHead.tsx'
import { CardShell } from './CardShell.tsx'
import type { CardKit } from './kit.ts'
import { cardText } from './messages-card.ts'
import type { CardWriting } from './card-writing.ts'
import { useCardHand } from './use-card-hand.ts'
import { useCard, type CardNow } from './use-card.ts'
import { useFollowed } from './use-followed.ts'
import '../styles/record-card.css'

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
  /** Null: not a row of the table, or this person writes nothing there. */
  readonly restoring: Restoring | null
  /** Of the record as the table knows it: a later one, and the card is read again. Null: it has no such row. */
  readonly version: number | null
  /** Something of the row is still on its way to the server. */
  readonly isSaving: boolean
  /** What the record that was read is called. It must keep its identity. */
  readonly onNamed: (key: string) => void
  /** The queue its values are written into; null: not there yet, or nobody writes before this table. */
  readonly writing?: CardWriting | null
  /** The card has a value this person may change. It must keep its identity. */
  readonly onWritable?: (() => void) | undefined
  /** There is no such record for this person. It too. */
  readonly onGone?: () => void
}

const NEVER = (): (() => void) => () => undefined
const NO_TURN = (): number => 0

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
      context: { t, locale, lists: layout?.lists ?? {} },
      say: (key, params) => cardText(locale, key, params),
      ...{ hrefOf, hand },
      onOpen: (to) => {
        onFollowed()
        onOpen(to)
      },
    }),
    [t, locale, layout, hrefOf, onOpen, onFollowed, hand],
  )

  // Nothing on it is for this person.
  if (problem === 'other') return null
  return (
    <CardShell
      {...{ isFull, titleId }}
      onClose={props.onClose}
      onStep={(way) => {
        cells?.step(way)
      }}
    >
      <CardHead
        {...{ kit, titleId, titleRef, layout, record, back }}
        title={problem === null ? title : typeName(now, locale)}
        address={new URL(hrefOf(at), window.location.origin).href}
        steps={props.steps}
        onClose={props.onClose}
      />
      {problem === null ? (
        <CardContent {...props} {...{ kit, now, tab, scrollRef, held }} version={newest} />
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
    </CardShell>
  )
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
