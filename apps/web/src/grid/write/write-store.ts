import type { ApiResult } from '../../api/contract.ts'
import type { RecordsClient, WroteRecord } from '../../api/records-client.ts'
import { changesOf, type CellSpot, type SpotValue } from './cell-spot.ts'
import { fateOf } from './fate.ts'
import { NOTHING_KEPT, type Keeper, type Kept } from './keeper.ts'
import { dropped, insisted, listed, retried, sent } from './pending-fate.ts'
import {
  decide,
  isLive,
  opened,
  opening,
  put,
  typedInto,
  withoutBox,
  type Pending,
  type Queue,
  type ReadRow,
  type Trouble,
  type Typed,
  type TypedAt,
} from './pending.ts'
import { AT_ONCE, nextToGo } from './schedule.ts'
import {
  answered,
  isLeftOver,
  NOTHING,
  read,
  type WriteState,
  type WriteView,
} from './write-state.ts'
import { seenOf, type SeenRow, type WritesSeen } from './writes-seen.ts'

// Sends what is typed into cells, one write after the other, and loses none (decision 0024, section 4).
// It belongs to one person and one project, and lives longer than the table: a person who goes to another
// page of the project goes on being saved. It knows no React, no record type and no field.

/** The page gives a request up by then, and sends it again. */
const ANSWER_WITHIN_MS = 20_000

export interface Clock {
  readonly now: () => number
  /** Returns what cancels it. */
  readonly after: (ms: number, run: () => void) => () => void
}

export interface CellAt {
  readonly view: WriteView
  readonly record: string
  readonly spot: CellSpot
  /** As the table has it; not there for a record that is only being opened. */
  readonly row?: SeenRow
}

export interface WriteStore {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => WritesSeen
  /** To be taken before a list is asked for, and given with its rows. */
  readonly turn: () => number
  readonly saw: (view: WriteView, rows: readonly SeenRow[], turn: number) => void
  /** Records this person has written since; on their way too: the server may have them already. */
  readonly changedSince: (turn: number) => ReadonlySet<string>

  /** The cell is opened: what stands there now is what the new value is compared with. */
  readonly open: (at: CellAt) => void
  readonly type: (text: string) => void
  readonly close: () => void
  readonly write: (at: CellAt, typed: Typed & { readonly value: SpotValue['value'] }) => void
  /** The text could not be read as a value: it is listed and never sent. */
  readonly refuse: (at: CellAt, text: string, trouble: Trouble) => void
  readonly create: (
    at: Pick<CellAt, 'view' | 'record'>,
    cells: readonly (Typed & SpotValue)[],
  ) => void

  readonly retry: (id: string) => void
  /** Mine is to be written over theirs. */
  readonly insist: (id: string) => void
  readonly drop: (id: string) => void
  /** The rights or the definition changed: nothing that was read before is shown any more. */
  readonly forgetRead: () => void
  readonly dismiss: (record: string) => void

  /** The connection is back. */
  readonly wake: () => void
  /** The same person is signed in again; or they said that what is left over is to be saved. */
  readonly resume: () => void
  /** The page may be gone in a moment. */
  readonly flush: () => void
  /** Leaves all of it, for good. */
  readonly dropAll: () => void
  readonly stop: () => void
}

export interface WriteStoreOptions {
  readonly client: Pick<RecordsClient, 'createRecord' | 'updateRecord'>
  readonly person: string
  readonly project: string
  readonly keeper: Keeper
  readonly clock: Clock
  readonly newId: () => string
}

export function createWriteStore(options: WriteStoreOptions): WriteStore {
  const { client, person, project, keeper, clock, newId } = options
  let state = NOTHING
  let unreadable = 0
  let snapshot = seenOf(state, unreadable)
  /** Until it is known what this tab had kept, nothing goes and nothing is kept over it. */
  let isReady = false
  let isStopped = false
  let turn = 0
  let inFlight: ReadonlySet<string> = new Set()
  let cancelWake = (): void => undefined
  const listeners = new Set<() => void>()

  const keep = (): void => {
    if (isReady && !isStopped) keeper.save(state.queue, state.views)
  }
  function change(next: WriteState): void {
    const isKept = next.queue === state.queue && next.views === state.views
    state = next
    if (!isKept) keep()
    snapshot = seenOf(state, unreadable)
    for (const listener of [...listeners]) listener()
  }
  const typed = (next: Queue): void => {
    change({ ...state, queue: next })
    pump()
  }
  const fresh = (): { readonly id: string; readonly now: number } => ({
    ...{ id: newId(), now: clock.now() },
  })
  const nextTurn = (): number => {
    turn += 1
    return turn
  }

  /** The table and the row the person looks at. */
  function lookAt({ view, record, row }: CellAt): ReadRow | null {
    const views = new Map([...state.views, [view.id, view]])
    const next = { ...state, views }
    state = row === undefined ? next : read(next, { ...row, view: view.id }, 0)
    return rowIn(record, view.id)
  }
  function rowIn(record: string, view: string): ReadRow | null {
    const known = state.rows.get(record)
    return known?.view === view ? known : null
  }
  const typedAt = ({ record, spot, view }: CellAt): TypedAt => ({
    ...{ record, spot, view: view.id, spots: view.spots },
  })

  function wakeAt(at: number): void {
    cancelWake()
    cancelWake = clock.after(Math.max(0, at - clock.now()), pump)
  }

  /** Sends what may go now. */
  function pump(): void {
    if (!isReady || isStopped || state.halted !== null) return
    const now = clock.now()
    if (isLeftOver(state, now)) {
      change({ ...state, halted: 'left_over' })
      return
    }
    if (now < state.restUntil) {
      wakeAt(state.restUntil)
      return
    }
    const atOnce = state.silent > 0 ? 1 : AT_ONCE
    const one = nextToGo(state.queue, { inFlight, atOnce, now })
    if (one !== undefined) {
      take(one)
      pump()
      return
    }
    const later = state.queue.filter((other) => isLive(other) && other.notBefore > now)
    if (later.length > 0) wakeAt(Math.min(...later.map(({ notBefore }) => notBefore)))
  }

  /** Its turn has come: compared with what is known of the record, unless it was on its way before. */
  function take(one: Pending): void {
    const mine = nextTurn()
    if (one.phase === 'sent') {
      inFlight = new Set([...inFlight, one.id])
      void send(one, mine)
      return
    }
    const decision = decide(one, rowIn(one.record, one.view))
    if (decision.is === 'drop') {
      const queue = state.queue.filter((other) => other !== one)
      change({ ...state, queue, savedAt: clock.now() })
      return
    }
    if (decision.is !== 'send') {
      const trouble: Trouble =
        decision.is === 'ask'
          ? { code: 'version_conflict', asks: decision.asks }
          : { code: 'unknown_field' }
      change({ ...state, queue: listed(state.queue, one, trouble) })
      return
    }
    // Kept as sent before it is: a page that is loaded again sends the same request, not a second one.
    const request = { id: newId(), version: decision.version }
    inFlight = new Set([...inFlight, one.id])
    change({ ...state, queue: sent(state.queue, one.id, request) })
    void send({ ...one, phase: 'sent', request }, mine)
  }

  async function ask({
    kind,
    record,
    view,
    cells,
    request,
  }: Pending): Promise<ApiResult<WroteRecord>> {
    const table = state.views.get(view)
    if (table === undefined || request === null) throw new Error('a write without its table')
    const written = cells.map(({ spot, value = null }) => ({ spot, value }))
    const { type, columns } = table
    const frame = { requestId: request.id, person, columns }
    return kind === 'create'
      ? client.createRecord(project, type, { ...frame, id: record, values: changesOf(written) })
      : client.updateRecord(project, type, record, {
          ...{ ...frame, version: request.version, changes: changesOf(written) },
        })
  }

  /** No answer in time, or none at all, is as when there is no connection. */
  function answerTo(one: Pending): Promise<ApiResult<WroteRecord>> {
    const none = {
      ok: false,
      error: { code: 'network_error', fields: [], retryAfterSeconds: null },
    } as const
    return new Promise((resolve) => {
      const cancel = clock.after(ANSWER_WITHIN_MS, () => {
        resolve(none)
      })
      ask(one)
        .catch(() => none)
        .then((result) => {
          cancel()
          resolve(result)
        }, resolve)
    })
  }

  async function send(one: Pending, mine: number): Promise<void> {
    const result = await answerTo(one)
    inFlight = new Set([...inFlight].filter((id) => id !== one.id))
    // Left meanwhile, with all the others.
    const now = state.queue.find(({ id }) => id === one.id)
    if (isStopped || now === undefined) return
    const end = nextTurn()
    change(answered(state, now, fateOf(result), { now: clock.now(), turn: mine, end }))
    pump()
  }

  const begin = (kept: Kept): void => {
    isReady = true
    unreadable = kept.unreadable
    // What was typed since the page is there came after it.
    change({
      ...state,
      queue: [...kept.queue, ...state.queue],
      views: new Map([...kept.views, ...state.views]),
    })
    pump()
  }
  void keeper
    .open()
    .catch(() => NOTHING_KEPT)
    .then(begin)

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => snapshot,
    turn: nextTurn,
    saw: (view, rows, asked) => {
      const known = rows.filter(({ id }) => state.rows.has(id))
      if (known.length === 0) return
      change(known.reduce((all, row) => read(all, { ...row, view: view.id }, asked), state))
    },
    changedSince: (since) =>
      new Set([
        ...state.saved.filter((one) => one.turn > since).map(({ record }) => record),
        ...state.queue.filter(({ phase }) => phase === 'sent').map(({ record }) => record),
      ]),
    open: (at) => {
      const row = lookAt(at)
      change({ ...state, queue: opened(state.queue, typedAt(at), row, fresh()) })
    },
    // Kept when the page is left (flush): not with every letter.
    type: (text) => {
      state = { ...state, queue: typedInto(state.queue, text) }
      snapshot = seenOf(state, unreadable)
    },
    close: () => {
      change({ ...state, queue: withoutBox(state.queue) })
    },
    write: (at, value) => {
      const row = lookAt(at)
      typed(put(state.queue, typedAt(at), value, row, fresh()))
    },
    refuse: (at, text, trouble) => {
      const row = lookAt(at)
      typed(put(state.queue, typedAt(at), { text }, row, { ...fresh(), trouble }))
    },
    create: ({ view, record }, cells) => {
      state = { ...state, views: new Map([...state.views, [view.id, view]]) }
      typed(opening(state.queue, { record, view: view.id }, cells, fresh()))
    },
    retry: (id) => {
      typed(retried(state.queue, id))
    },
    insist: (id) => {
      const one = state.queue.find((other) => other.id === id)
      typed(insisted(state.queue, id, one === undefined ? null : rowIn(one.record, one.view)))
    },
    drop: (id) => {
      typed(dropped(state.queue, id))
    },
    forgetRead: () => {
      change({ ...state, rows: new Map(), meanwhile: new Map() })
    },
    dismiss: (record) => {
      const left = [...state.meanwhile].filter(([id]) => id !== record)
      change({ ...state, meanwhile: new Map(left) })
    },
    wake: () => {
      const queue = state.queue.map((one) => ({ ...one, notBefore: 0 }))
      change({ ...state, queue, restUntil: 0 })
      pump()
    },
    resume: () => {
      const now = clock.now()
      const isAgreed = state.halted === 'left_over'
      const queue = state.queue.map((one) => (isAgreed ? { ...one, at: now } : one))
      change({ ...state, queue, halted: null })
      pump()
    },
    flush: keep,
    dropAll: () => {
      change({ ...NOTHING, saved: state.saved, savedAt: state.savedAt })
      keeper.forget()
    },
    stop: () => {
      keep()
      isStopped = true
      cancelWake()
      keeper.close()
    },
  }
}
