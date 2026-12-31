import type { ErrorCode } from '../api/contract.ts'
import { askSurely } from '../modules/sure-request.ts'
import type { Desk } from './design-desk.ts'
import { withoutColumn, type DesignRunOptions, type Said, type Undo } from './design-state.ts'

// Taking the last change of a table back (decision 0031, section 5): the one whose name was read beside the button, and
// no other. Sent again after an answer that was lost, it is the same request.

/** Refusals after which what can be taken back is another thing than what the panel shows. */
const LOOK_AGAIN: ReadonlySet<ErrorCode> = new Set([
  ...([
    'column_in_use',
    'option_in_use',
    'option_not_closable',
    'place_in_use',
    'not_latest',
  ] as const),
])

/** Of the change that is taken back: one id, however often it is sent. */
interface Undoing {
  readonly patchId: string
  readonly id: string
  readonly isLost: boolean
}

export interface TakeBack {
  readonly undo: (patchId: string) => void
  /** `last`: the last change there is by now. */
  readonly wasRead: (last: string | null) => void
}

export function createTakeBack(desk: Desk, { revert }: Pick<DesignRunOptions, 'revert'>): TakeBack {
  const { seen, set, turnTo } = desk
  let undoing: Undoing | null = null

  const send = async (
    { patchId, is: kind, label, was: old = null }: Undo,
    { id, isLost: wasLost }: Undoing,
  ): Promise<void> => {
    const outcome = await askSurely(
      desk.watched(() => revert({ id, patchId })),
      wasLost,
    )
    if (!desk.isOpen()) return
    if (desk.isRefusedAll()) {
      desk.shut(outcome.is === 'unknown')
      return
    }
    if (outcome.is === 'done') {
      const { versionId, field } = outcome.data
      const { design, added } = seen()
      const isTaken = kind === 'add' ? added.includes(field) : kind === 'places'
      undoing = null
      // Its row would open a page of a column that is not there.
      const isGone = kind === 'add' || kind === 'restore'
      const left = design && isGone ? withoutColumn(design, field) : design
      turnTo('list', {
        isUnsettled: false,
        done: { was: 'undone', kind, label, old, field, patchId },
        // The column whose name went back is still there.
        added: isTaken ? [] : added,
        from: null,
        design: left && { ...left, baseVersionId: versionId, undo: null },
      })
      desk.changed()
      void desk.read()
      return
    }
    if (outcome.is === 'refused') {
      const { error } = outcome
      undoing = null
      set({ work: null, isWaiting: false, isUnsettled: false, done: null })
      set({ said: { is: 'refused', by: 'undoing', error } })
      // Of the table under the panel that is said as well: it is another one by now.
      if (error.code === 'not_latest') desk.changed()
      if (desk.isMissed() || LOOK_AGAIN.has(error.code)) void desk.read()
      return
    }
    const isLost = outcome.is === 'unknown' || outcome.mayBeDone
    undoing = { patchId, id, isLost }
    const said: Said | null = outcome.is === 'unknown' ? { is: 'unknown', by: 'undoing' } : null
    set({ work: null, isWaiting: false, isUnsettled: isLost, said })
    if (outcome.is === 'session' && outcome.whose === 'other') desk.leave()
    else if (desk.isMissed()) void desk.read()
  }

  return {
    undo: (patchId) => {
      const { stage, work, design } = seen()
      const undo = design?.undo ?? null
      if (stage !== 'list' || work !== null) return
      if (undo === null || undo.isUsed || undo.isKept === true || undo.patchId !== patchId) return
      const now =
        undoing?.patchId === patchId ? undoing : { patchId, id: crypto.randomUUID(), isLost: false }
      undoing = now
      // An answer that is still on its way would put the name of another change over the one that is taken back.
      desk.giveUpReading()
      set({ work: 'undoing', said: null })
      void send(undo, now)
    },
    wasRead: (last) => {
      if (undoing?.isLost !== true || undoing.patchId === last) return
      // Nobody knew whether it was taken back, and it is not the last one any more: "press again" would be of another.
      undoing = null
      const { stage, said } = seen()
      if (stage !== 'list') return
      set({ isUnsettled: false, said: said?.is === 'unknown' ? null : said })
      desk.changed()
    },
  }
}
