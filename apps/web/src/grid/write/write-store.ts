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
  withoutOpen,
  type Pending,
  type Queue,
  type ReadRow,
  type Trouble,
  type Typed,
  type TypedAt,
} from './pending.ts'
import { AT_ONCE, nextToGo } from './schedule.ts'
import { asNewest, knownIn } from './known-rows.ts'
import {
  answered,
  forgotten,
  isLeftOver,
  NOTHING,
  read,
  unpaused,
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
  /** What this tab had kept is read: until then `seen` does not have it. */
  readonly isRead: () => boolean
  /** To be taken before a list is asked for, and given with its rows. */
  readonly turn: () => number
  readonly saw: (view: WriteView, rows: readonly SeenRow[], turn: number) => void
  /** Records this person has written since; on their way too: the server may have them already. */
  readonly changedSince: (turn: number) => ReadonlySet<string>

  /** The cell is opened: what stands there now is what the new value is compared with. */
  readonly open: (at: CellAt) => void
  readonly type: (text: string) => void
  /** Esc: what was typed there is not wanted. */
  readonly close: () => void
  /** The table goes from the screen: a text in the open cell is not thrown away, it is listed. */
  readonly leave: () => void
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
  /** It is over: `halted` says so, and from then on nothing that is typed is taken. */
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
  /** All of it was left before it was known what was kept. */
  let isLeft = false
  let turn = 0
  let inFlight: readonly Pending[] = []
  let pumpedAt = 0
  let cancelWake = (): void => undefined
  const listeners = new Set<() => void>()

  const isEnded = (): boolean => state.halted === 'ended'
  /** What would look as if it was taken is not done any more once it is over. */
  const untilEnd =
    <A extends readonly unknown[]>(work: (...given: A) => void) =>
    (...given: A): void => {
      if (!isEnded()) work(...given)
    }
  const keep = (): void => {
    if (isReady) keeper.save(state.queue, state.views)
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

  const withView = (view: WriteView): WriteState =>
    state.views.get(view.id) === view
      ? state
      : { ...state, views: new Map([...state.views, [view.id, view]]) }

  /** The table and the row the person looks at. */
  function lookAt({ view, record, row }: CellAt): ReadRow | null {
    const next = withView(view)
    state = row === undefined ? next : read(next, { ...row, view: view.id }, 0)
    return rowIn(record, view.id)
  }
  function rowIn(record: string, view: string): ReadRow | null {
    return knownIn(state.rows, record, view) ?? null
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
    if (!isReady || state.halted !== null) return
    const now = clock.now()
    // The clock of the computer was set back: what is to wait until then would wait for hours.
    if (now < pumpedAt) state = unpaused(state)
    pumpedAt = now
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
    const going: Pending = { ...one, phase: 'sent', request }
    // In flight first: a listener that writes is not to send anything twice.
    inFlight = [...inFlight, going]
    change({ ...state, queue: sent(state.queue, one.id, request) })
    void send(going, mine)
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
    inFlight = [...inFlight.filter(({ id }) => id !== one.id), one]
    const result = await answerTo(one)
    inFlight = inFlight.filter(({ id }) => id !== one.id)
    if (isEnded()) return
    // Not there: left meanwhile, with all the others. What was typed since has waited for the way.
    const now = state.queue.find(({ id }) => id === one.id)
    if (now !== undefined) {
      const at = { now: clock.now(), turn: mine, end: nextTurn() }
      change(answered(state, now, fateOf(result), at))
    }
    pump()
  }

  const begin = (kept: Kept): void => {
    const { queue, views, unreadable: broken } = isLeft ? NOTHING_KEPT : kept
    isReady = true
    unreadable = broken
    // What was typed since the page is there came after it.
    change({
      ...state,
      queue: [...queue, ...state.queue],
      views: new Map([...views, ...state.views]),
    })
    if (isEnded()) keeper.close()
    else pump()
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
    isRead: () => isReady,
    turn: nextTurn,
    saw: (view, rows, asked) => {
      if (asked < state.forgottenAt) return
      const ids = new Set([
        ...[...state.rows.values()].map(({ id }) => id),
        ...state.queue.map(({ record }) => record),
      ])
      const known = rows.filter(({ id }) => ids.has(id))
      if (known.length === 0) return
      const next = withView(view)
      const told = (all: WriteState, row: SeenRow): WriteState =>
        read(all, asNewest(all.rows, { ...row, view: view.id }, all.views), asked)
      change(known.reduce(told, next))
    },
    changedSince: (since) =>
      new Set([
        ...state.saved.filter((one) => one.turn > since).map(({ record }) => record),
        ...state.queue.filter(({ phase }) => phase === 'sent').map(({ record }) => record),
      ]),
    open: untilEnd((at) => {
      const row = lookAt(at)
      change({ ...state, queue: opened(state.queue, typedAt(at), row, fresh()) })
    }),
    // Kept when the page is left (flush): not with every letter.
    type: untilEnd((text) => {
      state = { ...state, queue: typedInto(state.queue, text) }
      snapshot = seenOf(state, unreadable)
    }),
    close: untilEnd(() => {
      change({ ...state, queue: withoutBox(state.queue) })
    }),
    leave: untilEnd(() => {
      change({ ...state, queue: withoutOpen(state.queue) })
    }),
    write: untilEnd((at, value) => {
      const row = lookAt(at)
      typed(put(state.queue, typedAt(at), value, row, fresh()))
    }),
    refuse: untilEnd((at, text, trouble) => {
      const row = lookAt(at)
      typed(put(state.queue, typedAt(at), { text }, row, { ...fresh(), trouble }))
    }),
    create: untilEnd(({ view, record }, cells) => {
      state = withView(view)
      typed(opening(state.queue, { record, view: view.id }, cells, fresh()))
    }),
    retry: untilEnd((id) => {
      typed(retried(state.queue, id, clock.now()))
    }),
    insist: untilEnd((id) => {
      const one = state.queue.find((other) => other.id === id)
      const row = one === undefined ? null : rowIn(one.record, one.view)
      typed(insisted(state.queue, id, row, clock.now()))
    }),
    drop: untilEnd((id) => {
      typed(dropped(state.queue, id))
    }),
    forgetRead: () => {
      change(forgotten(state, nextTurn()))
    },
    dismiss: (record) => {
      const left = [...state.meanwhile].filter(([id]) => id !== record)
      change({ ...state, meanwhile: new Map(left) })
    },
    wake: () => {
      change(unpaused(state))
      pump()
    },
    resume: untilEnd(() => {
      const now = clock.now()
      const isAgreed = state.halted === 'left_over'
      const queue = state.queue.map((one) => (isAgreed ? { ...one, at: now } : one))
      change({ ...state, queue, halted: null })
      pump()
    }),
    flush: keep,
    dropAll: () => {
      isLeft = !isReady
      const { saved, savedAt, forgottenAt } = state
      const halted = isEnded() ? 'ended' : null
      change({ ...NOTHING, saved, savedAt, forgottenAt, halted })
      keeper.forget()
    },
    stop: () => {
      if (isEnded()) return
      keep()
      cancelWake()
      // Not before what was typed is kept too, behind what is still being read; unless all of it was left.
      if (isReady || isLeft) keeper.close()
      change({ ...state, halted: 'ended' })
    },
  }
}
