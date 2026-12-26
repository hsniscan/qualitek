import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { RecordRefusal } from '../api/record-refusals.ts'
import type { ReadRecord, RecordDeletion, WroteRecord } from '../api/records-client.ts'
import type { GridRow } from '../grid/types.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { WriteView } from '../grid/write/write-state.ts'
import { askSurely, type Outcome } from '../modules/sure-request.ts'
import { createHold } from '../ui/hold.ts'

// One question whether a record is to be deleted, and what comes of it (decision 0023, NK-3 §2). It knows no React. The
// request does not go through the queue of the table: what the server refuses is read where the question was asked. What
// was done is said to the queue at once, for it to be undone.

export type Linkers = NonNullable<RecordRefusal['linkers']>

export type Stage =
  /** `was`: how the row read before somebody else changed it; null: nobody has. */
  | { readonly is: 'asked' | 'sent'; readonly was: GridRow | null }
  | { readonly is: 'linked'; readonly linkers: Linkers; readonly hasHidden: boolean }
  | { readonly is: 'refused'; readonly code: ErrorCode }
  /** No answer came: it may be deleted. */
  | { readonly is: 'unknown' }

export interface DeletionSeen {
  readonly stage: Stage
  /** What they are asked about: its version is the one that is deleted. */
  readonly row: GridRow
  /** Why it cannot be deleted now, by what they typed into it; null: it can. */
  readonly held: 'saving' | 'unsaved' | null
  /** The buttons have only just come, or say something else than before: no press is taken yet. */
  readonly isHeld: boolean
}

export interface DeletionRun {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => DeletionSeen
  /** Of every press on a button: whether it is taken. */
  readonly take: () => boolean
  /** "Delete", also once more after no answer came. What is pressed while it cannot be done is not remembered. */
  readonly confirm: () => void
  /** They leave it. Not while it is on its way. */
  readonly close: () => void
  /** The page is taken away. What is on its way is still told to the queue. */
  readonly leave: () => void
}

export interface DeletionOptions {
  readonly send: (
    asked: Pick<RecordDeletion, 'requestId' | 'version'>,
  ) => Promise<ApiResult<WroteRecord>>
  readonly store: WriteStore
  readonly view: WriteView
  readonly row: GridRow
  /** The row as the queue knows it by now. */
  readonly rowNow: () => GridRow
  readonly newId?: () => string
  /** The session is over, or somebody else's. */
  readonly onSession: (whose: 'other' | 'nobody') => void
  /** The window goes. `isOutdated`: the rows on screen say something else than the server. */
  readonly onEnd: (isOutdated: boolean) => void
}

/** What was sent, and is sent again as it was. */
interface Request {
  readonly requestId: string
  readonly version: number
  /** Of the queue, before it was sent first. */
  readonly turn: number
}

const asRow = ({ id, version, key, values, closed, can }: ReadRecord): GridRow => ({
  ...{ id, version, values, closed, key: key ?? '' },
  ...(can === undefined ? {} : { can }),
})

export function createDeletionRun(options: DeletionOptions): DeletionRun {
  const { store, view, send, rowNow, onSession, onEnd } = options
  const { newId = () => crypto.randomUUID() } = options
  const { id: record, key } = options.row
  const named = key === '' ? {} : { name: key }
  const listeners = new Set<() => void>()
  const heldNow = (): DeletionSeen['held'] => store.seen().heldFrom(record)
  let seen: DeletionSeen = {
    ...{ stage: { is: 'asked', was: null }, row: options.row, held: heldNow(), isHeld: true },
  }
  let request: Request | null = null
  let isOver = false
  let isOutdated = false

  const change = (next: Partial<DeletionSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }
  const hold = createHold(() => {
    change({ isHeld: false })
  })
  /** Another question, or another answer: whoever still presses means the one before. */
  const turnTo = (next: Partial<DeletionSeen>): void => {
    hold.begin()
    change({ ...next, isHeld: true })
  }
  hold.begin()

  const unlisten = store.subscribe(() => {
    const held = heldNow()
    if (held === seen.held || seen.stage.is !== 'asked') return
    // What was typed is saved now: the question is about the row as it is with that.
    if (held === null) turnTo({ held, row: rowNow() })
    else change({ held })
  })
  const end = (): void => {
    if (isOver) return
    isOver = true
    unlisten()
    hold.stop()
    onEnd(isOutdated)
  }
  /** Nobody knows whether it is there: that is said, and "Undo" does not go past it. */
  const unsure = (turn: number): void => {
    store.removed({ ...{ view, record, operation: null }, ...named }, turn)
    isOutdated = true
  }

  function settle(outcome: Outcome<WroteRecord>, { turn }: Request): void {
    switch (outcome.is) {
      case 'done': {
        const { operationId, record: there } = outcome.data
        // Somebody has brought it back before the answer was asked for again.
        if (there !== null) unsure(turn)
        else store.removed({ ...{ view, record, operation: operationId }, ...named }, turn)
        end()
        return
      }
      case 'unknown':
        turnTo({ stage: { is: 'unknown' } })
        return
      case 'session':
        if (outcome.mayBeDone) unsure(turn)
        end()
        onSession(outcome.whose)
        return
      case 'refused':
        refused(outcome.error)
    }
  }
  function refused({
    code,
    recordRefusal: more = {},
  }: Extract<Outcome<WroteRecord>, { readonly is: 'refused' }>['error']): void {
    request = null
    isOutdated = true
    const { now, linkers = [], hasHidden = false } = more
    if (code === 'record_deleted' || code === 'not_found') {
      store.foundDeleted(record, { view: view.id, ...named })
      end()
    } else if (code === 'record_linked') turnTo({ stage: { is: 'linked', linkers, hasHidden } })
    else if (code !== 'version_conflict' || now === undefined)
      turnTo({ stage: { is: 'refused', code } })
    else if (now.can?.delete === false) turnTo({ stage: { is: 'refused', code: 'forbidden' } })
    // They read what it says now, and press once more or not.
    else turnTo({ stage: { is: 'asked', was: seen.row }, row: asRow(now), held: heldNow() })
  }
  async function ask(mine: Request, wasLost: boolean): Promise<void> {
    const { stage } = seen
    change({ stage: { is: 'sent', was: stage.is === 'asked' ? stage.was : null } })
    const { requestId, version } = mine
    settle(await askSurely(() => send({ requestId, version }), wasLost), mine)
  }

  const close = (): void => {
    if (isOver || seen.stage.is === 'sent') return
    if (seen.stage.is === 'unknown' && request !== null) unsure(request.turn)
    end()
  }
  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    take: hold.take,
    confirm: () => {
      const { stage, row } = seen
      if (isOver || !hold.take()) return
      if (stage.is === 'unknown' && request !== null) void ask(request, true)
      if (stage.is !== 'asked' || heldNow() !== null) return
      request = { requestId: newId(), version: row.version, turn: store.turn() }
      void ask(request, false)
    },
    close,
    leave: close,
  }
}
