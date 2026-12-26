import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ReadRecord, WroteRecord } from '../api/records-client.ts'
import type { Awaited, There } from '../grid/write/bin.ts'
import type { MovedRecord, WriteStore } from '../grid/write/write-store.ts'
import type { WriteView } from '../grid/write/write-state.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely, lookAfter, type Outcome } from '../modules/sure-request.ts'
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
  /**
   * They leave the window: it goes at once. What is on its way goes on, and what comes of it is told to the queue, which
   * says it under the table.
   */
  readonly close: () => void
  /** The page is taken away: the same, and wherever they are now, they are not shown that their session is over. */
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
  /** A record is there again, or may be. `isGone`: so is the window, and they may be typing in the table by now. */
  readonly onReturned: (isGone: boolean) => void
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
  /** The window has gone. */
  let isGone = false
  /** So has its page. */
  let isAway = false
  /** Since then: those that did not come back, or by somebody else. */
  let stayed: readonly { readonly request: Request; readonly found?: There }[] = []

  const change = (next: Partial<RestoringSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }
  const hold = createHold(() => {
    change({ isHeld: false })
  })
  const moved = (): void => {
    if (isGone) return
    hold.begin()
    change({ isHeld: true })
  }
  /** What is said under a record comes or goes: the buttons of those below it are somewhere else then. */
  const turnTo = (record: string, stage: RowStage | null): void => {
    const before = seen.stages.get(record)
    const others = [...seen.stages].filter(([id]) => id !== record)
    change({ stages: new Map([...others, ...(stage === null ? [] : [[record, stage] as const])]) })
    if (isBox(before) !== isBox(stage ?? undefined)) moved()
  }

  const told = (
    { record: { id, key: before }, requestId }: Request,
    key = before,
  ): Omit<MovedRecord, 'operation'> => ({
    ...{ view, record: id, request: requestId },
    ...(key === '' ? {} : { name: key }),
  })
  /** It did not come back: that is read in the window, or in the line under the table where there is none any more. */
  const stays = (request: Request, reason: Reason): void => {
    turnTo(request.record.id, { is: 'refused', reason })
    if (isGone) stayed = [...stayed, { request }]
  }
  const keep = (request: Request): void => {
    unsettled = new Map([...unsettled, [request.record.id, request]])
  }

  /** Nobody knows whether it is there, or it may still come: that is said, and "Undo" does not go past it. */
  const tellUnsure = (request: Request, found?: Awaited, many?: number): void => {
    store.restored({ ...told(request), operation: null, row: null, found, many }, request.turn)
  }
  const returned = (): void => {
    onReturned(isGone)
  }
  /** Of all of them, and what is not good news last: only that stays in the line under the table. */
  const tellRest = (): void => {
    const refused = stayed.filter(({ found }) => found === undefined)
    const many = refused.length + unsettled.size
    for (const { request, found } of stayed.filter((one) => one.found !== undefined))
      store.notReturned({ ...told(request), found }, request.turn)
    for (const { request } of refused) store.notReturned({ ...told(request), many }, request.turn)
    stayed = []
    for (const request of unsettled.values())
      tellUnsure(request, request.isInBin === true ? 'in_bin' : undefined, many)
    if (unsettled.size > 0) returned()
  }
  function close(): void {
    if (isGone) return
    hold.stop()
    // They are not in the table yet: the list may still be read from its beginning.
    tellRest()
    isGone = true
    // They may press "Undo" before the answer: it is about these. What is said of them then takes the place of this.
    if (onItsWay !== null)
      for (const request of [onItsWay, ...waiting.map((one) => one.request)])
        tellUnsure(request, 'under_way')
    onEnd()
  }

  function done(request: Request, { operationId, record: row, ...more }: WroteRecord): void {
    const { id, key: before } = request.record
    if (row === null && more.replayed === true) {
      tellUnsure(request)
      returned()
      turnTo(id, { is: 'refused', reason: 'deleted_again' })
      return
    }
    // What stands in its number may be called otherwise by now.
    const key = row?.key ?? before
    store.restored({ ...told(request, key), operation: operationId, row }, request.turn)
    returned()
    const lost = (more.notRestored ?? []).filter((one) => one.id === id).map(({ path }) => path)
    turnTo(id, { is: 'back', key, lost: [...new Set(lost)] })
  }

  /**
   * No answer came: the record itself is looked at. Is it there, the same request says once more by which operation,
   * for it to be undone; that is not needed to know that it is back.
   */
  async function look(request: Request): Promise<void> {
    const { id } = request.record
    const found = await lookAfter(() => read(id))
    if (found?.ok !== true) {
      const isInBin = found?.error.code === 'not_found'
      // It may be in the bin only because the request has not come through yet.
      keep(isInBin ? { ...request, isInBin } : request)
      turnTo(id, isInBin ? { is: 'refused', reason: 'unanswered' } : { is: 'unknown' })
      return
    }
    const again = await askPatiently(
      () => send(id, request.requestId),
      () => true,
    )
    if (again?.ok === true) done(request, again.data)
    else if (again?.error.code === 'not_deleted') there(request)
    else {
      const { data: row } = found
      const key = row.key ?? request.record.key
      store.restored({ ...told(request, key), operation: null, row }, request.turn)
      returned()
      turnTo(id, { is: 'back', key, lost: [] })
    }
  }
  /** Somebody else has brought it back; or they themselves, and the list they have pressed in was older. */
  function there(request: Request): void {
    const { id, key } = request.record
    const isOwn = store.seen().isBroughtBack(id)
    turnTo(id, isOwn ? { is: 'back', key, lost: [] } : { is: 'there' })
    if (isGone) stayed = [...stayed, { request, found: isOwn ? 'own' : 'there' }]
    returned()
  }

  async function settle(request: Request, outcome: Outcome<WroteRecord>): Promise<void> {
    switch (outcome.is) {
      case 'done':
        done(request, outcome.data)
        return
      case 'unknown':
        await look(request)
        return
      case 'refused': {
        const { code } = outcome.error
        if (code === 'not_deleted') there(request)
        else stays(request, code)
        return
      }
      case 'session':
        await ofSession(request, outcome)
    }
  }
  async function ofSession(
    request: Request,
    { whose, mayBeDone }: Extract<Outcome<WroteRecord>, { readonly is: 'session' }>,
  ): Promise<void> {
    // Those that wait are not sent: nothing becomes of them either, unless they were sent before.
    const all: readonly Waiting[] = [{ request, after: null, wasLost: mayBeDone }, ...waiting]
    waiting = []
    for (const one of all) if (one.wasLost) keep(one.request)
    if (whose === 'other') await onSession('other')
    for (const one of all)
      if (one.wasLost) turnTo(one.request.record.id, one.after ?? { is: 'unknown' })
      else stays(one.request, 'person_changed')
    if (whose === 'other') return
    // Nothing is on its way any more.
    onItsWay = null
    close()
    if (!isAway) await onSession('nobody')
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
    if (isGone) tellRest()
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
      if (isGone || !hold.take()) return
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
    close,
    leave: () => {
      isAway = true
      close()
    },
  }
}
