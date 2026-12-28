import { useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactElement } from 'react'
import type { Restoring } from '../grid/history/HistoryBody.tsx'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { nameByLinks, openTab } from './card-lines.ts'
import type { CardAt, CardReader } from './card-reader.ts'
import { CardContent, CardProblem } from './CardContent.tsx'
import { CardHead, type CardHeadProps } from './CardHead.tsx'
import { CardShell } from './CardShell.tsx'
import type { CardKit } from './kit.ts'
import { cardText } from './messages-card.ts'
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
  /** There is no such record for this person. It too. */
  readonly onGone?: () => void
}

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
  } = props
  const now = useCard(reader, at, version, props.acted)
  const { layout, record, problem } = now
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const title = titleOf(now, locale)

  useEffect(() => {
    if (record !== null && title !== '') onNamed(title)
  }, [record, title, onNamed])
  const isGone = problem === 'gone'
  useEffect(() => {
    if (isGone) onGone?.()
  }, [isGone, onGone])

  useLayoutEffect(() => {
    if (isFull || focus > 0) titleRef.current?.focus()
  }, [isFull, focus])

  const { onFollowed, scrollRef } = useFollowed(at, titleRef)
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
      hrefOf,
      onOpen: (to) => {
        onFollowed()
        onOpen(to)
      },
    }),
    [t, locale, layout, hrefOf, onOpen, onFollowed],
  )

  // Nothing on it is for this person.
  if (problem === 'other') return null
  const tab = layout === null ? undefined : openTab(layout, props.tab)
  return (
    <CardShell {...{ isFull, titleId }} onClose={props.onClose}>
      <CardHead
        {...{ kit, titleId, titleRef, layout, record, back }}
        title={problem === null ? title : typeName(now, locale)}
        address={new URL(hrefOf(at), window.location.origin).href}
        steps={props.steps}
        onClose={props.onClose}
      />
      {problem === null ? (
        <CardContent {...props} {...{ kit, now, tab, scrollRef }} />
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
