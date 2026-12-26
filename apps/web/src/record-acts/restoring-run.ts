import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ReadRecord, WroteRecord } from '../api/records-client.ts'
import type { MovedRecord, WriteStore } from '../grid/write/write-store.ts'
import type { WriteView } from '../grid/write/write-state.ts'
import { askSurely, type Outcome } from '../modules/sure-request.ts'
import { createHold } from '../ui/hold.ts'

// Bringing records back from the bin, one after the other in the order they were pressed, and what came of each
// (decision 0023, NK-3 §3). It knows no React. As a deletion it does not go through the queue of the table, and what
// was done is said to the queue at once: "Undo" is about that then, and asks before it deletes the record again.

/** What kept it in the bin. Beside those of the server: */
export type Reason =
  | ErrorCode
  /** something they did with it before is still on its way */
  | 'saving'
  /** it came back, and somebody has deleted it again before that was known */
  | 'deleted_again'
  /** no answer came, and it is still in the bin; pressed again, the same request is sent */
  | 'unanswered'

export type Back =
  | { readonly is: 'refused'; readonly reason: Reason }
  /** No answer came: it may be back. */
  | { readonly is: 'unknown' }

export type RowStage =
  /** `after`: what was said of it before that press. */
  | { readonly is: 'sent'; readonly after: Back | null }
  /** `lost`: its fields a link of which did not come back. */
  | { readonly is: 'back'; readonly key: string; readonly lost: readonly string[] }
  /** Somebody had brought it back already. */
  | { readonly is: 'there' }
  | Back

export interface RestoringSeen {
  /** By record; one that is not in it was not pressed. */
  readonly stages: ReadonlyMap<string, RowStage>
  /** The buttons have only just come to where they are: no press is taken yet. */
  readonly isHeld: boolean
}

export interface PressedRecord {
  readonly id: string
  /** Empty: records of its type have none. */
  readonly key: string
}

export interface RestoringRun {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => RestoringSeen
  /** Other buttons are there now, or stand somewhere else. */
  readonly moved: () => void
  readonly press: (record: PressedRecord) => void
  /** They leave the window; with something on its way it goes once that is done, and stays when it was not. */
  readonly close: () => void
  /** The page is taken away. What comes of what is on its way is told to the queue, whatever that is. */
  readonly leave: () => void
}

export interface RestoringOptions {
  readonly send: (record: string, requestId: string) => Promise<ApiResult<WroteRecord>>
  /** The record as it is; not_found: it is in the bin. */
  readonly read: (record: string) => Promise<ApiResult<ReadRecord>>
  readonly store: WriteStore
  readonly view: WriteView
  readonly newId?: () => string
  /**
   * The session is over, or somebody else's. After 'other' it is asked who is there: it comes back when the page is still
   * this person's, or nobody could say.
   */
  readonly onSession: (whose: 'other' | 'nobody') => Promise<void>
  /** A record is there again, or may be. */
  readonly onReturned: () => void
  readonly onEnd: () => void
}

/** What was sent, and is sent again as it was. */
interface Request {
  readonly record: PressedRecord
  readonly requestId: string
  /** Of the queue, when it was pressed. */
  readonly turn: number
  /** It was in the bin when it was looked at last. */
  readonly isInBin?: true
}
interface Waiting {
  readonly request: Request
  readonly after: Back | null
  /** It was sent before, and no answer came. */
  readonly wasLost: boolean
}

const isBox = (stage: RowStage | undefined): boolean =>
  stage?.is === 'refused' ||
  stage?.is === 'unknown' ||
  (stage?.is === 'sent' && stage.after !== null) ||
  (stage?.is === 'back' && stage.lost.length > 0)

export function createRestoringRun(options: RestoringOptions): RestoringRun {
  const { send, read, store, view, onSession, onReturned, onEnd } = options
  const { newId = () => crypto.randomUUID() } = options
  const listeners = new Set<() => void>()
  let seen: RestoringSeen = { stages: new Map(), isHeld: false }
  /** Those without an answer. */
  let unsettled: ReadonlyMap<string, Request> = new Map()
  let waiting: readonly Waiting[] = []
  let onItsWay: Request | null = null
  let isOver = false
  let isLeaving = false
  /** Nobody looks at it any more. */
  let isLeft = false

  const change = (next: Partial<RestoringSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }
  const hold = createHold(() => {
    change({ isHeld: false })
  })
  const moved = (): void => {
    if (isOver) return
    hold.begin()
    change({ isHeld: true })
  }
  /** What is said under a record comes or goes: the buttons of those below it are somewhere else then. */
  const turnTo = (record: string, stage: RowStage | null): void => {
    const before = seen.stages.get(record)
    const others = [...seen.stages].filter(([id]) => id !== record)
    change({ stages: new Map([...others, ...(stage === null ? [] : [[record, stage] as const])]) })
    if (isBox(before) !== isBox(stage ?? undefined)) moved()
    if (stage?.is === 'refused' || stage?.is === 'unknown') isLeaving = false
  }

  const told = (
    { record: { id, key: before }, requestId }: Request,
    key = before,
  ): Omit<MovedRecord, 'operation'> => ({
    ...{ view, record: id, request: requestId },
    ...(key === '' ? {} : { name: key }),
  })
  /** It did not come back: read in the window, or where nobody is there any more, in the line under the table. */
  const stays = (request: Request, reason: Reason): void => {
    turnTo(request.record.id, { is: 'refused', reason })
    if (isLeft) store.notReturned(told(request), request.turn)
  }

  /** Nobody knows whether it is there: that is said, and "Undo" does not go past it. */
  const tellUnsure = (request: Request): void => {
    store.restored({ ...told(request), operation: null, row: null }, request.turn)
  }
  const unsure = (request: Request): void => {
    tellUnsure(request)
    onReturned()
  }
  function end(): void {
    if (isOver) return
    isOver = true
    hold.stop()
    for (const request of unsettled.values()) if (request.isInBin !== true) unsure(request)
    onEnd()
  }

  function done(request: Request, { operationId, record: row, ...more }: WroteRecord): void {
    const { id, key: before } = request.record
    if (row === null && more.replayed === true) {
      unsure(request)
      turnTo(id, { is: 'refused', reason: 'deleted_again' })
      return
    }
    // What stands in its number may be called otherwise by now.
    const key = row?.key ?? before
    store.restored({ ...told(request, key), operation: operationId, row }, request.turn)
    onReturned()
    const lost = (more.notRestored ?? []).filter((one) => one.id === id).map(({ path }) => path)
    turnTo(id, { is: 'back', key, lost: [...new Set(lost)] })
  }

  /**
   * No answer came: the record itself is looked at. Is it there, the same request says once more by which operation,
   * for it to be undone; that is not needed to know that it is back.
   */
  async function look(request: Request): Promise<void> {
    const { id } = request.record
    const found = await read(id)
    if (found.ok) {
      const again = await send(id, request.requestId)
      if (again.ok) done(request, again.data)
      else if (again.error.code === 'not_deleted') there(id)
      else {
        const { data: row } = found
        store.restored({ ...told(request), operation: null, row }, request.turn)
        onReturned()
        turnTo(id, { is: 'back', key: row.key ?? request.record.key, lost: [] })
      }
      return
    }
    const isInBin = found.error.code === 'not_found'
    unsettled = new Map([...unsettled, [id, isInBin ? { ...request, isInBin } : request]])
    if (isInBin) stays(request, 'unanswered')
    else turnTo(id, { is: 'unknown' })
  }
  /** Somebody else has brought it back. */
  function there(id: string): void {
    turnTo(id, { is: 'there' })
    onReturned()
  }

  async function settle(request: Request, outcome: Outcome<WroteRecord>): Promise<void> {
    const { id } = request.record
    switch (outcome.is) {
      case 'done':
        done(request, outcome.data)
        return
      case 'unknown':
        await look(request)
        return
      case 'refused': {
        const { code } = outcome.error
        if (code === 'not_deleted') there(id)
        else stays(request, code)
        return
      }
      case 'session':
        for (const { request: other, after } of waiting) {
          turnTo(other.record.id, after)
          if (isLeft) store.notReturned(told(other), other.turn)
        }
        waiting = []
        if (outcome.whose === 'nobody') {
          if (outcome.mayBeDone) unsettled = new Map([...unsettled, [id, request]])
          end()
          void onSession('nobody')
          return
        }
        await onSession('other')
        if (outcome.mayBeDone) {
          unsettled = new Map([...unsettled, [id, request]])
          turnTo(id, { is: 'unknown' })
        } else stays(request, 'person_changed')
    }
  }

  async function sendAll(): Promise<void> {
    if (onItsWay !== null) return
    for (let next = waiting[0]; next !== undefined; next = waiting[0]) {
      const { request, wasLost } = next
      const { record, requestId } = request
      waiting = waiting.slice(1)
      onItsWay = request
      await settle(request, await askSurely(() => send(record.id, requestId), wasLost))
    }
    onItsWay = null
    if (isLeaving || isLeft) end()
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    moved,
    press: (record) => {
      if (isOver || !hold.take()) return
      const stage = seen.stages.get(record.id)
      if (stage?.is === 'sent' || stage?.is === 'back' || stage?.is === 'there') return
      // An undoing of theirs may be bringing it back.
      if (store.seen().heldFrom(record.id) === 'saving') {
        turnTo(record.id, { is: 'refused', reason: 'saving' })
        return
      }
      const again = unsettled.get(record.id)
      unsettled = new Map([...unsettled].filter(([id]) => id !== record.id))
      const { requestId, turn } = again ?? { requestId: newId(), turn: store.turn() }
      const request = { record, requestId, turn }
      waiting = [...waiting, { request, after: stage ?? null, wasLost: again !== undefined }]
      turnTo(record.id, { is: 'sent', after: stage ?? null })
      void sendAll()
    },
    close: () => {
      isLeaving = true
      if (onItsWay === null) end()
    },
    leave: () => {
      if (isOver || isLeft) return
      isLeft = true
      if (onItsWay === null) {
        end()
        return
      }
      // They may press "Undo" before the answer: it is about these. What is said of them then takes the place of this.
      for (const request of [onItsWay, ...waiting.map((one) => one.request)]) tellUnsure(request)
    },
  }
}
