import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { RecordRefusal } from '../api/record-refusals.ts'
import type { ReadRecord, RecordDeletion, WroteRecord } from '../api/records-client.ts'
import type { GridRow } from '../grid/types.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { WriteView } from '../grid/write/write-state.ts'
import { askPatiently } from '../modules/patience.ts'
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
  /** No answer came: it may be deleted. `isThere`: a moment ago it was not, and it may still be. */
  | { readonly is: 'unknown'; readonly isThere: boolean }

export interface DeletionSeen {
  readonly stage: Stage
  /** What they are asked about: its version is the one that is deleted. */
  readonly row: GridRow
  /** Why it cannot be deleted now, by what they typed into it; null: it can. */
  readonly held: 'saving' | 'unsaved' | null
  /** The button that confirms has only just come, or says something else than before: no press is taken yet. */
  readonly isHeld: boolean
}

export interface DeletionRun {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => DeletionSeen
  /** Of every press on that button: whether it is taken. */
  readonly take: () => boolean
  /** "Delete", also once more after no answer came. What is pressed while it cannot be done is not remembered. */
  readonly confirm: () => void
  /** They leave it. Not while it is on its way. */
  readonly close: () => void
  /** The page is taken away. What is on its way is told to the queue at once, and whatever comes of it as well. */
  readonly leave: () => void
}

export interface DeletionOptions {
  readonly send: (
    asked: Pick<RecordDeletion, 'requestId' | 'version'>,
  ) => Promise<ApiResult<WroteRecord>>
  /** The record as it is; not_found: it is in the bin, or closed to this person. */
  readonly read: () => Promise<ApiResult<ReadRecord>>
  readonly store: WriteStore
  readonly view: WriteView
  readonly row: GridRow
  /** The row as the queue knows it by now. */
  readonly rowNow: () => GridRow
  readonly newId?: () => string
  /**
   * The session is over, or somebody else's. After 'other' it is asked who is there: it comes back when the page is still
   * this person's, or nobody could say.
   */
  readonly onSession: (whose: 'other' | 'nobody') => Promise<void>
  readonly onEnd: (rows: RowsAfter) => void
}

/**
 * The window goes, and the rows on screen are as the server has them; `older` than what it has said; or nobody knows, and
 * they are to be read from the beginning: one that this person may have deleted would stay where it is otherwise.
 */
export type RowsAfter = 'same' | 'older' | 'unsure'

/** What was sent, and is sent again as it was. */
interface Request {
  readonly requestId: string
  readonly version: number
  /** Of the queue, before it was sent first. */
  readonly turn: number
}

/** They have waited for two answers already: so long for a third. */
const LOOK_MS = 5_000
const nothingAfter = (ms: number): Promise<null> =>
  new Promise((resolve) => {
    setTimeout(() => {
      resolve(null)
    }, ms)
  })

const asRow = ({ id, version, key, values, closed, can }: ReadRecord): GridRow => ({
  ...{ id, version, values, closed, key: key ?? '' },
  ...(can === undefined ? {} : { can }),
})

export function createDeletionRun(options: DeletionOptions): DeletionRun {
  const { store, view, send, read, rowNow, onSession, onEnd } = options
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
  /** Nobody looks at it any more. */
  let isLeft = false
  let rows: RowsAfter = 'same'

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
    onEnd(rows)
  }
  /** What is said to the queue of one request: the last of it holds. */
  const tell = (
    { turn, requestId }: Request,
    operation: string | null,
    found?: 'gone' | 'there',
  ): void => {
    store.removed({ ...{ view, record, operation, found, request: requestId }, ...named }, turn)
  }
  /** Nobody knows whether it is there: that is said, and "Undo" does not go past it. */
  const unsure = (mine: Request, isThere = false): void => {
    // It was said when they left, and nothing more is known.
    if (!isLeft || isThere) tell(mine, null, isThere ? 'there' : undefined)
    rows = 'unsure'
  }

  function settle(outcome: Outcome<WroteRecord>, mine: Request, isThere: boolean): void {
    switch (outcome.is) {
      case 'done': {
        const { operationId, record: there } = outcome.data
        // Somebody has brought it back before the answer was asked for again.
        if (there !== null) unsure(mine)
        else tell(mine, operationId)
        end()
        return
      }
      case 'unknown':
        if (isLeft) {
          unsure(mine, isThere)
          end()
        } else turnTo({ stage: { is: 'unknown', isThere } })
        return
      case 'session':
        void ofSession(outcome, mine)
        return
      case 'refused':
        refused(outcome.error, mine)
    }
  }
  async function ofSession(
    { whose, mayBeDone }: Extract<Outcome<WroteRecord>, { readonly is: 'session' }>,
    mine: Request,
  ): Promise<void> {
    if (mayBeDone) unsure(mine)
    else if (isLeft) stays('person_changed', mine)
    if (mayBeDone || whose === 'nobody') end()
    // Whoever has left may have signed out since: they are not to be shown that their session is over.
    if (whose === 'nobody' && isLeft) return
    await onSession(whose)
    // The page is still theirs: they are told that nothing was done.
    if (!isOver) stays('person_changed', mine)
  }
  /** Nothing was done, and why. */
  function stays(code: ErrorCode, mine: Request): void {
    if (!isLeft) {
      turnTo({ stage: { is: 'refused', code } })
      return
    }
    store.notRemoved({ ...{ view, record, request: mine.requestId }, ...named }, mine.turn)
    end()
  }
  function refused(
    {
      code,
      recordRefusal: more = {},
    }: Extract<Outcome<WroteRecord>, { readonly is: 'refused' }>['error'],
    mine: Request,
  ): void {
    request = null
    rows = 'older'
    const { now, linkers = [], hasHidden = false } = more
    if (code === 'record_deleted' || code === 'not_found') {
      store.foundDeleted(record, { view: view.id, request: mine.requestId, ...named })
      end()
    } else if (isLeft) stays(code, mine)
    else if (code === 'record_linked') turnTo({ stage: { is: 'linked', linkers, hasHidden } })
    else if (code !== 'version_conflict' || now === undefined) stays(code, mine)
    else if (now.can?.delete === false) stays('forbidden', mine)
    // They read what it says now, and press once more or not.
    else turnTo({ stage: { is: 'asked', was: seen.row }, row: asRow(now), held: heldNow() })
  }
  async function ask(mine: Request, wasLost: boolean): Promise<void> {
    const { stage } = seen
    change({ stage: { is: 'sent', was: stage.is === 'asked' ? stage.was : null } })
    const { requestId, version } = mine
    const sent = (isLost: boolean): Promise<Outcome<WroteRecord>> =>
      askSurely(() => send({ requestId, version }), isLost)
    const outcome = await sent(wasLost)
    if (outcome.is !== 'unknown') {
      settle(outcome, mine, false)
      return
    }
    // The record itself says more. It being there does not say that the request never came through: it may come late.
    const there = await Promise.race([askPatiently(read, () => true), nothingAfter(LOOK_MS)])
    if (there?.ok === true && there.data.version === version) {
      settle(outcome, mine, true)
      return
    }
    const isGone = there?.ok === false && there.error.code === 'not_found'
    // Gone, or not as it was: the same request can delete nothing any more, and its answer says whose doing it is.
    const said = isGone || there?.ok === true ? await sent(true) : outcome
    if (isGone && said.is === 'unknown') {
      tell(mine, null, 'gone')
      rows = 'older'
      end()
    } else settle(said, mine, false)
  }

  const close = (): void => {
    const { stage } = seen
    if (isOver || stage.is === 'sent') return
    if (stage.is === 'unknown' && request !== null) unsure(request, stage.isThere)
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
    leave: () => {
      close()
      if (isOver || isLeft) return
      isLeft = true
      // Whoever comes back before the answer finds it as the last thing they did.
      if (request !== null) tell(request, null)
    },
  }
}
