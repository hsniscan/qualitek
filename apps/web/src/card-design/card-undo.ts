import type { ErrorCode } from '../api/contract.ts'
import { askSurely } from '../modules/sure-request.ts'
import type { CardDesk } from './card-desk.ts'
import type { CardRunOptions, Done } from './card-state.ts'

// Taking the last change of a card back (decision 0032, 7c): from the card it was saved on, or from the page it is arranged
// on. As with a table (table-design/take-back.ts) it is that change and no other, and the same request until it is known
// what became of it.

/** Refusals after which it cannot be taken back any more. */
const PAST: ReadonlySet<ErrorCode> = new Set([...(['not_latest', 'already_reverted'] as const)])

interface Undoing {
  readonly patchId: string
  readonly id: string
  readonly isLost: boolean
}
export interface CardUndo {
  readonly undo: (patchId: string) => void
  /** `last`: the last change there is by now. */
  readonly wasRead: (last: string | null) => void
}

export function createCardUndo(
  desk: CardDesk,
  { revert }: Pick<CardRunOptions, 'revert'>,
): CardUndo {
  const { seen, set, turnTo } = desk
  let undoing: Undoing | null = null

  /** What is arranged is of the card, so that is read; where it was saved nothing is arranged. */
  const readAnew = (): void => {
    desk.changed()
    if (seen().stage === 'card') void desk.read()
  }
  const send = async ({ patchId, id, isLost: wasLost }: Undoing): Promise<void> => {
    const outcome = await askSurely(
      desk.watched(() => revert({ id, patchId })),
      wasLost,
    )
    if (!desk.isOpen()) return
    if (desk.isRefusedAll()) {
      desk.shut(outcome.is === 'unknown')
      return
    }
    const { stage, design, done: before } = seen()
    if (outcome.is === 'done') {
      undoing = null
      const done: Done = { was: 'undone', patchId, effect: null, newTab: null }
      turnTo(stage, { done, isUnsettled: false, design: design && { ...design, undo: null } })
      readAnew()
      return
    }
    if (outcome.is === 'refused') {
      const { error } = outcome
      undoing = null
      const done = PAST.has(error.code) ? null : before
      const said = { is: 'refused', by: 'undoing', error } as const
      set({ work: null, isWaiting: false, isUnsettled: false, said, done })
      if (PAST.has(error.code)) readAnew()
      else desk.catchUp()
      return
    }
    const isLost = outcome.is === 'unknown' || outcome.mayBeDone
    undoing = { patchId, id, isLost }
    const said = outcome.is === 'unknown' ? ({ is: 'unknown', by: 'undoing' } as const) : null
    set({ work: null, isWaiting: false, isUnsettled: isLost, said })
    if (outcome.is === 'session' && outcome.whose === 'other') desk.leave()
    else desk.catchUp()
  }

  return {
    undo: (patchId) => {
      const { stage, work, design, done } = seen()
      const own = done?.was === 'arranged' ? done.patchId : null
      const last = stage === 'card' ? design?.undo?.patchId : stage === 'done' ? own : null
      if (work !== null || last !== patchId) return
      const now =
        undoing?.patchId === patchId ? undoing : { patchId, id: crypto.randomUUID(), isLost: false }
      undoing = now
      // An answer that is still on its way would be of the card from before it.
      desk.giveUpReading()
      set({ work: 'undoing', said: null })
      void send(now)
    },
    wasRead: (last) => {
      if (undoing?.isLost !== true || undoing.patchId === last) return
      // Nobody knew whether it was taken back, and it is not the last one any more: "press again" would be of another.
      undoing = null
      const { said } = seen()
      set({ isUnsettled: false, said: said?.is === 'unknown' ? null : said })
      desk.changed()
    },
  }
}
