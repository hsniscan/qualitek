import { useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  cardIn,
  cardPath,
  currentState,
  modulePath,
  onEntryChange,
  stepBack,
  writeCard,
  type CardAt,
} from '../routing/routing.ts'
import { readStep, type CardStep } from './card-place.ts'

export interface CardPlaceOptions {
  readonly projectId: string
  readonly moduleId: string
  /** The table the card stands beside. */
  readonly viewId: string
  /** Who is signed in here. */
  readonly person: string
  /** Of the address. */
  readonly card: CardAt | null
}

/** Where the card is, and what leads elsewhere with it (decision 0032, section 4). The functions stay the same. */
export interface CardPlace {
  readonly at: CardAt | null
  /** It was opened from this record, in the same card; null: from the table, or with a link. */
  readonly from: CardAt | null
  readonly isLinked: boolean
  readonly canGoBack: boolean
  /** From the table: a step of the back button, unless a card is there already. */
  readonly open: (at: CardAt) => void
  /** The person went to another row: the card, if there is one, goes with them, and a chain of records ends. */
  readonly follow: (at: CardAt) => void
  /** A record the one in the card is linked to. */
  readonly openLinked: (at: CardAt) => void
  /** To the record it was opened from, as the back button does. */
  readonly back: () => void
  /** To the table, whatever was opened since; never away from the site. */
  readonly close: () => void
  /** For a link, and to be copied: no step is made by it. */
  readonly hrefOf: (at: CardAt) => string
}

const isSame = (one: CardAt | null, other: CardAt): boolean =>
  one?.type === other.type && one.id === other.id
const stepText = (): string => JSON.stringify(cardIn(currentState()) ?? null)

export function useCardPlace(options: CardPlaceOptions): CardPlace {
  const { projectId, moduleId, viewId, person, card } = options
  const table = modulePath(projectId, moduleId, viewId)
  const text = useSyncExternalStore(onEntryChange, stepText)
  const from = useMemo(() => {
    const step = readStep({ card: JSON.parse(text) as unknown }, person)
    return card === null ? null : (step?.from ?? null)
  }, [text, person, card])

  /** Read when it is needed: two presses may come before anything is drawn. */
  const stepNow = useCallback((): CardStep | null => readStep(currentState(), person), [person])
  const cardNow = useCallback(
    (): string | null =>
      window.location.pathname.startsWith(`${table}/r/`) ? window.location.pathname : null,
    [table],
  )
  const hrefOf = useCallback((at: CardAt) => cardPath(table, at), [table])

  const follow = useCallback(
    (at: CardAt) => {
      const [path, step] = [cardNow(), stepNow()]
      if (path === null || (path === hrefOf(at) && step?.from == null)) return
      writeCard(hrefOf(at), step === null ? null : { ...step, from: null }, { replace: true })
    },
    [cardNow, stepNow, hrefOf],
  )
  const open = useCallback(
    (at: CardAt) => {
      if (cardNow() !== null) {
        follow(at)
        return
      }
      const base = window.location.pathname === modulePath(projectId, moduleId) ? 'module' : 'table'
      const step: CardStep = { person, depth: 1, base, from: null }
      writeCard(hrefOf(at), step, { replace: false })
    },
    [cardNow, follow, hrefOf, person, projectId, moduleId],
  )
  const openLinked = useCallback(
    (at: CardAt) => {
      if (card === null || cardNow() !== hrefOf(card) || isSame(card, at)) return
      const { depth, base } = stepNow() ?? { depth: 0, base: 'card' }
      const origin = { type: card.type, id: card.id }
      const step: CardStep = { person, depth: depth + 1, base, from: origin }
      writeCard(hrefOf(at), step, { replace: false })
    },
    [card, cardNow, stepNow, hrefOf, person],
  )
  const back = useCallback(() => {
    if (stepNow()?.from != null) stepBack(1)
  }, [stepNow])
  const close = useCallback(() => {
    if (cardNow() === null) return
    const step = stepNow()
    // It came with a link: the page before is no page of this site, or none at all.
    const toTable = (): void => {
      writeCard(table, null, { replace: true })
    }
    if (step === null) toTable()
    else stepBack(step.depth, step.base === 'card' ? toTable : null)
  }, [cardNow, stepNow, table])

  const isLinked = from !== null
  return {
    ...{ at: card, from, isLinked, canGoBack: isLinked },
    ...{ open, follow, openLinked, back, close, hrefOf },
  }
}
