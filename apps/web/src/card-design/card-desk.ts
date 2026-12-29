import type { ApiResult } from '../api/contract.ts'
import type { CardDesign, DesignField } from '../api/card-design-client.ts'
import { askPatiently } from '../modules/patience.ts'
import type { AgreedDesk } from '../table-design/agreed-change.ts'
import { isClosing } from '../table-design/design-desk.ts'
import { carriedDraft, type LostBox, type LostTab } from './card-carry.ts'
import { draftOf, fieldsIn, isMoved, stillChosen } from './card-draft.ts'
import type { CardRunOptions, CardSeen, Stage } from './card-state.ts'

// What the page of a card shows, and how it is read (decision 0032, 7c); as that of a table (table-design/design-desk.ts).
// What is read anew never takes away what they have arranged: that is carried over to it.

/** Where what they do is not disturbed: the card is read once there is nothing else to do. */
export const HELD: ReadonlySet<Stage> = new Set([
  ...(['where', 'name', 'box', 'tab', 'effect'] as const),
])

const NOTHING_READ = {
  ...{ design: null, draft: null, chosen: [], naming: null, editing: null, tab: null },
  ...{ effect: null, carried: null, unread: null, done: null },
} as const

export interface CardDesk extends AgreedDesk {
  readonly seen: () => CardSeen
  readonly subscribe: (listener: () => void) => () => void
  readonly set: (part: Partial<CardSeen>) => void
  /** Something else comes to stand where they look. */
  readonly turnTo: (stage: Stage, part?: Partial<CardSeen>) => void
  /** Null: nobody waits for it any more. */
  readonly read: () => Promise<ApiResult<CardDesign> | null>
  /** An answer that is still on its way is not taken any more; it is read once there is nothing else to do. */
  readonly giveUpReading: () => void
  /** Reads the card where that was missed meanwhile. */
  readonly catchUp: () => void
  /** Back to the card, which is caught up with. */
  readonly toCard: (part?: Partial<CardSeen>) => void
  /** The card is another one because of what was done here. */
  readonly changed: () => void
  readonly renewed: () => void
  readonly stop: () => void
}

const isSameCard = (one: CardDesign, other: CardDesign): boolean =>
  JSON.stringify([one.tabs, one.hidden]) === JSON.stringify([other.tabs, other.hidden])

/** `wasRead`: with the last change there is by now, once it is shown. */
export function createCardDesk(
  { read: ask, onChanged, onOtherPerson }: CardRunOptions,
  wasRead: (last: string | null) => void,
): CardDesk {
  const listeners = new Set<() => void>()
  let state: CardSeen = {
    ...{ ...NOTHING_READ, stage: 'card', turn: 0, isReading: true },
    ...{ work: null, isWaiting: false, said: null, isUnsettled: false, isShut: false },
  }
  let isOver = false
  let reads = 0
  /** The card is about to be read anew because of what was done here. */
  let isOwnChange = false
  let isMissed = false
  let isRefusedAll = false

  const set = (part: Partial<CardSeen>): void => {
    if (isOver) return
    state = { ...state, ...part }
    for (const listener of [...listeners]) listener()
  }
  const turnTo = (stage: Stage, part: Partial<CardSeen> = {}): void => {
    set({ stage, turn: state.turn + 1, work: null, isWaiting: false, said: null, ...part })
  }
  const isOpen = (): boolean => !isOver
  const shut = (isUnsettled = state.isUnsettled): void => {
    if (isOver) return
    reads += 1
    turnTo(state.stage, { ...NOTHING_READ, isReading: false, isShut: true, isUnsettled })
    onChanged()
  }
  const leave = (): void => {
    if (isOver) return
    set(NOTHING_READ)
    isOver = true
    onOtherPerson()
  }

  /** What they have arranged and chosen, on the card as it is by now. */
  const carried = (design: CardDesign): Partial<CardSeen> => {
    const { design: was, draft, stage, work, said } = state
    if (was === null || draft === null || !isMoved(was, draft)) return { draft: draftOf(design) }
    if (isSameCard(was, design)) return {}
    const { draft: next, ...now } = carriedDraft(was, design, draft)
    const told = fieldsIn(design)
    const names = new Set([...(state.carried?.lost ?? []), ...now.lost].map(({ name }) => name))
    const lost: readonly DesignField[] = [...names].flatMap((name) => told.get(name) ?? [])
    const lostBoxes: readonly LostBox[] = [...(state.carried?.lostBoxes ?? []), ...now.lostBoxes]
    // Where they wait it is said with what comes next.
    const lostTabs: readonly LostTab[] = [...(state.carried?.lostTabs ?? []), ...now.lostTabs]
    const isTold = stage === 'card' && work === null
    return {
      draft: next,
      carried: isTold ? null : { lost, lostBoxes, lostTabs },
      said: isTold ? { is: 'carried', lost, lostBoxes, lostTabs, isAgain: false } : said,
    }
  }
  const show = (design: CardDesign): void => {
    const next = { ...state, ...carried(design), design, isReading: false }
    const { draft, chosen } = next
    set({ ...next, chosen: draft === null ? [] : stillChosen(design, draft, chosen) })
    wasRead(design.undo?.patchId ?? null)
  }
  const read = async (): Promise<ApiResult<CardDesign> | null> => {
    reads += 1
    isMissed = false
    const own = reads
    set({ isReading: true, unread: null })
    const result = await askPatiently(ask, isOpen)
    // Another reading has begun since: that one is told.
    if (result === null || own !== reads) return result
    if (!result.ok && result.error.code === 'person_changed') {
      leave()
      return null
    }
    if (isClosing(result)) {
      shut()
      return null
    }
    if (result.ok) show(result.data)
    else set({ isReading: false, unread: result.error })
    return result
  }

  const catchUp = (): void => {
    if (isMissed && state.stage === 'card') void read()
  }

  return {
    ...{ set, turnTo, isOpen, shut, leave, read, catchUp },
    seen: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    isRefusedAll: () => isRefusedAll,
    watched: (send) => async () => {
      const result = await send()
      if (isClosing(result)) isRefusedAll = true
      const isWaiting = !result.ok && result.error.code === 'service_busy'
      if (isWaiting !== state.isWaiting) set({ isWaiting })
      return result
    },
    giveUpReading: () => {
      if (!state.isReading) return
      reads += 1
      isMissed = true
      set({ isReading: false })
    },
    toCard: (part = {}) => {
      turnTo('card', { naming: null, editing: null, tab: null, effect: null, ...part })
      catchUp()
    },
    changed: () => {
      if (isOver) return
      isOwnChange = true
      onChanged()
    },
    renewed: () => {
      const isOwn = isOwnChange
      isOwnChange = false
      const { stage, work, isShut } = state
      if (isOwn || isShut || stage === 'done') return
      if (HELD.has(stage) || work !== null) isMissed = true
      else void read()
    },
    stop: () => {
      isOver = true
    },
  }
}
