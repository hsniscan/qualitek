import type { ApiResult } from '../../api/contract.ts'
import type {
  RecordsClient,
  ResolveAsked,
  ResolvedCells,
  RevertedOperation,
  WroteRecord,
} from '../../api/records-client.ts'
import { waitsOf } from '../../proposals/waits.ts'
import { pathOf } from '../marks/marks.ts'
import type { ProposalsClient } from '../../api/proposals-client.ts'
import {
  takenBack,
  waitsIn,
  waitsRead,
  withdrawAnswered,
  type TakenBack,
  type Waits,
} from './asked.ts'
import { approvalAnswered, approvalAsked, judgedNow, type Asked } from './approval.ts'
import {
  foundDeleted,
  notRemoved,
  notReturned,
  removed,
  restored,
  type Awaited,
  type Found,
  type Moved,
  type MovedAt,
  type Several,
  type There,
} from './bin.ts'
import {
  changesOf,
  linkEdit,
  linksAt,
  ownLinkEdit,
  spotKey,
  type CellSpot,
  type SpotValue,
} from './cell-spot.ts'
import {
  accepted,
  discarded,
  folded,
  leftFor,
  ofPage,
  readied,
  seenThere,
  toBeSent,
  withoutUnbegun,
} from './drafts.ts'
import { fateOf } from './fate.ts'
import { withEmptied } from './goes-with.ts'
import { NOTHING_KEPT, type Keeper, type Kept } from './keeper.ts'
import { resolvedNames, sharedNames, unanswered } from './lookup-state.ts'
import {
  nextQuestion,
  settledLookups,
  unsharedOf,
  type Lookup,
  type LookupQuestion,
} from './lookup.ts'
import { chosenUnnamed, nameChosen, namesQuestion } from './names-of-chosen.ts'
import {
  dropped,
  emptiedBeside,
  insisted,
  listed,
  retried,
  sent,
  stoodAlready,
} from './pending-fate.ts'
import {
  begun,
  decide,
  has,
  isOnItsWay,
  isTold,
  isUnderText,
  opened,
  opening,
  plainIn,
  put,
  typedInto,
  withoutBox,
  withoutOpen,
  type CarriedText,
  type NewRow,
  type Pending,
  type Queue,
  type ReadRow,
  type Trouble,
  type Typed,
  type TypedAt,
} from './pending.ts'
import { agreedToPlaces, askedOfPlaces, withNamesOf, type PlacesKnown } from './renamed-places.ts'
import { ruled, rulesAsked, rulesGoing, rulesNotGoing, type RulesNews } from './rules-step.ts'
import { withRowNumbers } from './row-number.ts'
import { AT_ONCE, nextToGo } from './schedule.ts'
import { linkingSeen, movedOn, soughtAgain, type Linking, type Seeking } from './sought.ts'
import { asNewest, knownIn, withRow } from './known-rows.ts'
import type { Label } from '../types.ts'
import {
  answered,
  forgotten,
  isLeftOver,
  NOTHING,
  read,
  unpaused,
  withoutGivenBy,
  type WriteState,
  type WriteView,
} from './write-state.ts'
import {
  addedStep,
  boundStep,
  isMovedNow,
  placedAgain,
  placedBehind,
  settledSteps,
  soughtSteps,
  typedAgain,
  typedAt as typedStepAt,
  withoutStep,
  withRights,
  writtenSteps,
  type AddedRecord,
  type ManyKind,
  type Steps,
  type Way,
} from './steps.ts'
import { versionBefore } from './undo-behind.ts'
import {
  pressed,
  questionAnswered,
  reread,
  reversalOf,
  undoAnswered,
  workedOff,
} from './undoing.ts'
import { changedInWindow, type ChangedInWindow } from './window-change.ts'
import { isOfCard } from './view-id.ts'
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
  /** What the column is called. */
  readonly heading?: Label
  /** As the table has it; not there for a record that is only being opened. */
  readonly row?: SeenRow
  /** What the person has seen there, as `plainOf` has it, when that was not in the row: the row may be older. */
  readonly stood?: string
}

/** A window has deleted a record of the table, or brought it back; without an operation nobody knows whether it did. */
export interface MovedRecord extends Omit<Moved, 'view'> {
  readonly view: WriteView
}

/** A value of the row is right, or that is taken back. */
export interface Judgement {
  readonly view: WriteView
  /** As the person sees it. */
  readonly row: SeenRow
  readonly path: string
  readonly rule: string
  readonly isApproved: boolean
  /** What its column is called. */
  readonly heading: Label
  /** What people call the record. */
  readonly name?: string | undefined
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
  /** Those of the table that have come back since, though nobody was in the window any more. */
  readonly returnedSince: (view: string, turn: number) => readonly string[]

  /** The cell is opened: what stands there now is what the new value is compared with. */
  readonly open: (at: CellAt) => void
  readonly type: (text: string) => void
  /** Esc: what was typed there is not wanted. Of the box of this view only: another one may have been opened since. */
  readonly close: (view: string) => void
  /** The view goes from the screen: a text in its open cell is not thrown away, it is listed. */
  readonly leave: (view: string) => void
  readonly write: (at: CellAt, typed: Typed & { readonly value: SpotValue['value'] }) => void
  /**
   * The text names a record, a company or a person: the server is asked whom it means, and then that is written.
   * It waits for the cell that says among which records it is looked for.
   */
  readonly lookUp: (at: CellAt, typed: Omit<Typed, 'value'> & { readonly look: Lookup }) => void
  /** The text could not be read as a value: it is listed and never sent. `change`: of a list, and no text of a box. */
  readonly refuse: (
    at: CellAt,
    text: string,
    trouble: Trouble,
    change?: Pick<Typed, 'isChange' | 'links'>,
  ) => void
  readonly create: (
    at: Pick<CellAt, 'view' | 'record'>,
    cells: readonly (Typed & SpotValue)[],
  ) => void

  /** A row under the table that is to be filled in: it is opened once the person has left it. */
  readonly begin: (
    at: Pick<CellAt, 'view' | 'record'>,
    row: Omit<NewRow, 'waits'> & { readonly waits: readonly CarriedText[] },
  ) => void
  /** The record of the cell they are in; null: they are in none. */
  readonly stand: (record: string | null) => void
  /** The new row is filled in on a page of its own: it is not opened while anything in it is wrong. */
  readonly fillOnPage: (record: string) => void
  /** Enter on the number of a new row: what is in it is what they want. */
  readonly accept: (record: string) => void
  /** Leaves a new row with all that was typed into it. */
  readonly discard: (record: string) => void

  /** Whom these texts mean in a field of the table, before anything is written; null: nobody can say. */
  readonly whom: (
    view: WriteView,
    asked: Pick<ResolveAsked, 'field' | 'resolve'>,
  ) => Promise<ResolvedCells | null>

  readonly retry: (id: string) => void
  /** Mine is to be written over theirs; or the company, though others will see the record then. */
  readonly insist: (id: string) => void
  /** These cells of the record do not fit what was typed: they are emptied in the same request. */
  readonly emptyBeside: (id: string, spots: readonly CellSpot[]) => void
  readonly drop: (id: string) => void
  /** The rights or the definition changed: nothing that was read before is shown any more. */
  readonly forgetRead: () => void
  readonly dismiss: (record: string) => void

  /** What was done last in the table, and what was undone last there (undoing.ts). */
  readonly undo: (view: WriteView) => void
  readonly redo: (view: WriteView) => void
  /** Whether the record is to be deleted (`UndoSeen.question`). No: nothing is changed. */
  readonly answer: (question: string, isYes: boolean) => void
  /**
   * The strip over the table puts its rules to the records that stand, or undoes that: this is what has become of it,
   * and one step (rules-step.ts). `undo`: how the strip is asked to undo it when a press comes to that; false: it is
   * at something else.
   */
  readonly ruled: (view: string, news: RulesNews, undo: () => boolean) => void
  /**
   * A text is linked on many records at once, or values that waited are accepted, by a window over the table
   * (`boundStep`). `isThere` false: nothing was
   * written after all, or it is undone, or they leave the table.
   */
  readonly bound: (
    step: { readonly id: string; readonly view: string },
    isThere: boolean,
    kind?: ManyKind,
  ) => void
  /**
   * The person has opened a record elsewhere than in a cell of the table. Without an operation nobody knows whether it
   * was opened.
   */
  readonly added: (record: Omit<AddedRecord, 'id'>) => void
  /**
   * A window asks the server itself to delete a record, once the person has said so and nothing in it waits
   * (`WritesSeen.heldFrom`). What came of it is said here at once: it is the last thing they have done, and what else
   * was typed into the record is listed. `asked`: the turn before the request. With the same `request` it may be said
   * again, once more is known of it.
   */
  readonly removed: (
    record: MovedRecord & { readonly found?: Found | undefined },
    asked: number,
  ) => void
  /** The server refused that, or never heard of it, and nobody was in the window any more to read so. */
  readonly notRemoved: (record: Omit<MovedRecord, 'operation'>, asked: number) => void
  /** The same of one that was brought back; undoing that deletes it again, and asks. `row`: as the answer has it. */
  readonly restored: (
    record: MovedRecord &
      Several & { readonly row: SeenRow | null; readonly found?: Awaited | undefined },
    asked: number,
  ) => void
  /**
   * The server refused that, and nobody was in the window any more to read it. `found`: it was there already.
   */
  readonly notReturned: (
    record: Omit<MovedRecord, 'operation'> & Several & { readonly found?: There | undefined },
    asked: number,
  ) => void
  /**
   * A window has changed several cells of a record at once, or was to; asked and told as with `removed`. All of it is
   * one step.
   */
  readonly changed: (
    record: Omit<ChangedInWindow, 'view'> & Pick<MovedRecord, 'view'>,
    asked: number,
  ) => void
  /**
   * Nothing is asked while anything waits in the row (`judgeable`), nor kept until then. What came of it is told like a
   * press on "Undo" (`UndoSeen.notice`), and it is one step.
   */
  readonly judge: (judgement: Judgement) => void
  /**
   * The server says that the record is deleted already, or closed to them: it is drawn so, and is nothing they did.
   * `asked`: by a window over that table, to be told there.
   */
  readonly foundDeleted: (
    record: string,
    asked?: { readonly view: string; readonly name?: string; readonly request?: string },
  ) => void
  /**
   * There may be a record with this number by now: whatever waits for it is looked up again, and what comes of that is
   * told (`linking`). After `added`: what is linked to a record is undone before it.
   */
  readonly seek: (asked: Seeking, told: Omit<Linking, 'id' | 'cells'>) => void
  /** They have opened a record that they do not see: nothing can be linked to it, nor opened once more. */
  readonly openedUnseen: (key: string, told: Omit<Linking, 'id' | 'cells'>) => void

  /** The page has read what waits for a yes in these records; `turn`: when it was asked for. */
  readonly sawWaiting: (
    records: readonly string[],
    found: readonly (Waits & { readonly record: string })[],
    turn: number,
  ) => void
  /** What they have asked for in a cell is taken back: `id` is that of what waits there. */
  readonly withdraw: (asked: {
    readonly view: WriteView
    readonly id: string
    readonly record: string
    readonly path: string
  }) => void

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

export type WriteClient = Pick<
  RecordsClient,
  'createRecord' | 'updateRecord' | 'judgeDoubt' | 'resolve' | 'options' | 'revertOperation'
> & { readonly proposals: Pick<ProposalsClient, 'withdraw' | 'list'> }
export interface WriteStoreOptions {
  readonly client: WriteClient
  readonly person: string
  readonly project: string
  readonly keeper: Keeper
  readonly clock: Clock
  readonly newId: () => string
}

/** A list that was asked for since has it: somebody has brought it back, or it is open to this person again. */
function found(state: WriteState, record: string, asked: number): WriteState {
  const without = (gone: ReadonlyMap<string, number>): ReadonlyMap<string, number> =>
    asked > (gone.get(record) ?? Infinity)
      ? new Map([...gone].filter(([id]) => id !== record))
      : gone
  const [deleted, closed] = [without(state.deleted), without(state.closed)]
  return deleted === state.deleted && closed === state.closed
    ? state
    : { ...state, deleted, closed }
}

/** Of a queue that was gone through and left as it was. */
const isSameQueue = (one: Queue, other: Queue): boolean =>
  one.length === other.length && one.every((pending, at) => pending === other[at])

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
  /** Names are asked for one question at a time (decision 0021, section 3). */
  let isAsking = false
  let pumpedAt = 0
  let cancelWake = (): void => undefined
  /** Without an answer so far: said once more, it is the same request. */
  let unheard: Asked | null = null
  /** By the step: how the strip over the table is asked to undo it. */
  let undoes: ReadonlyMap<string, () => boolean> = new Map()
  const listeners = new Set<() => void>()

  const isEnded = (): boolean => state.halted === 'ended'
  /** What would look as if it was taken is not done any more once it is over. */
  const untilEnd =
    <A extends readonly unknown[]>(work: (...given: A) => void) =>
    (...given: A): void => {
      if (!isEnded()) work(...given)
    }
  /** Not what is being undone: a page that is loaded again shows what the server has. */
  const keep = (): void => {
    const queue = withoutUnbegun(state.queue).filter(({ kind }) => kind !== 'revert')
    if (isReady) keeper.save(queue, state.views)
  }
  function change(given: WriteState): void {
    const next = withoutGivenBy(given, state.saved)
    const { queue: anew, ids, sought } = movedOn(state.queue, next.queue)
    const queue = withRowNumbers(anew, next.rows)
    const isKept = queue === state.queue && next.views === state.views
    const steps = soughtSteps(placedBehind(next.steps, queue, ids), sought)
    state = { ...next, queue, steps: withRights(settledSteps(steps, queue), next.rows) }
    if (!isKept) keep()
    snapshot = seenOf(state, unreadable)
    for (const listener of [...listeners]) listener()
  }
  /** Something else is done now. While the server is still asked nobody has read what comes of it. */
  const stillToBeTold = (): WriteState['linking'] =>
    linkingSeen(state)?.isOpen === false ? null : state.linking
  const same = (steps: Steps): Steps => steps
  /** `stepped`: what the person has done with it. */
  const typed = (next: Queue, stepped: (steps: Steps, before: Queue) => Steps = same): void => {
    const steps = stepped(state.steps, state.queue)
    const isDone = steps !== state.steps
    const linking = isDone ? stillToBeTold() : state.linking
    change({
      ...state,
      queue: next,
      steps,
      linking,
      ...(isDone ? { notice: null, told: null } : {}),
    })
    pump()
  }
  const typedInCell = (next: Queue, { record, spot, view }: CellAt): void => {
    typed(next, (steps, before) =>
      typedStepAt(steps, before, next, { record, spot, view: view.id }),
    )
  }
  const typedWhole = (next: Queue, id: string | undefined): void => {
    typed(next, (steps, before) => (id === undefined ? steps : typedAgain(steps, before, next, id)))
  }
  const openingOf = (queue: Queue, record: string): string | undefined =>
    queue.find((one) => one.kind === 'create' && one.record === record)?.id
  const press = (view: WriteView, way: Way): void => {
    // Somebody else is signed in: nothing of what the first person did is shown, nor undone unseen.
    if (state.halted === 'person_changed') return
    const { id, now } = fresh()
    const linking = stillToBeTold()
    change(
      pressed({ ...withView(view), linking, told: null }, { ...{ view: view.id, way }, id, now }),
    )
    pump()
  }
  const moved = <M extends MovedRecord>(
    { view, ...record }: M,
    asked: number,
    change_: (now: WriteState, moved: Omit<M, 'view'> & Moved, at: MovedAt) => WriteState,
  ): void => {
    const at = { ...fresh(), turn: asked, end: nextTurn() }
    const now = { ...withView(view), linking: stillToBeTold() }
    change(change_(now, { ...record, view: view.id }, at))
    pump()
  }
  const fresh = (): { readonly id: string; readonly now: number } => ({
    ...{ id: newId(), now: clock.now() },
  })
  const nextTurn = (): number => {
    turn += 1
    return turn
  }

  /** Of a view that keeps more than it was given: which that was. */
  const madeOf = new WeakMap<WriteView, WriteView>()
  /**
   * A card that was arranged anew keeps the columns it had (decision 0032, 7c): of a value that is hidden while it is on
   * its way the answer is to say what stands there, or nobody could tell what somebody else has made of it.
   */
  function joined(before: WriteView | undefined, view: WriteView): WriteView {
    if (before?.type !== view.type || !isOfCard(view.id)) return view
    const keys = new Set(view.spots.map(spotKey))
    const spots = before.spots.filter((spot) => !keys.has(spotKey(spot)))
    const columns = before.columns.filter((path) => !view.columns.includes(path))
    if (spots.length + columns.length === 0) return view
    const both = {
      ...view,
      columns: [...view.columns, ...columns],
      spots: [...view.spots, ...spots],
    }
    madeOf.set(both, madeOf.get(view) ?? view)
    return both
  }
  /** What a table that was read before the last one says of its places is not true any more. */
  const toldBefore = new WeakSet<WriteView>()
  const withView = (view: WriteView): WriteState => {
    const before = state.views.get(view.id)
    if (before === view || (before !== undefined && madeOf.get(before) === view)) return state
    const names = toldBefore.has(view) ? state.names : withNamesOf(state.names, view)
    toldBefore.add(view)
    return { ...state, names, views: new Map([...state.views, [view.id, joined(before, view)]]) }
  }
  const places = (): PlacesKnown => ({
    names: state.names,
    typeOf: (id) => state.views.get(id)?.type,
  })
  /** Before anything goes: no value under a name it was not typed under. */
  function askOfPlaces(): void {
    const ids = new Set(inFlight.map(({ id }) => id))
    const { queue, beside } = askedOfPlaces(state.queue, { ...places(), inFlight: ids })
    if (isSameQueue(queue, state.queue)) return
    const steps = soughtSteps(state.steps, beside)
    // Done again a moment ago, it is asked about instead. What was undone, or done in another cell, is told as ever.
    const was = new Set(state.queue)
    const { notice } = state
    const again = new Set(
      notice?.way === 'redo' ? notice.done.map(({ spot }) => spotKey(spot)) : [],
    )
    const isOfAsked = queue.some(
      (one) =>
        !was.has(one) &&
        one.trouble?.code === 'place_renamed' &&
        one.record === notice?.record &&
        one.cells.some(({ spot }) => again.has(spotKey(spot))),
    )
    change({ ...state, queue, steps, notice: isOfAsked ? null : notice })
  }

  /** The table and the row the person looks at. */
  function lookAt({ view, record, row, spot }: CellAt): ReadRow | null {
    const next = withView(view)
    state = row === undefined ? next : read(next, { ...row, view: view.id }, 0)
    const known = knownIn(state.rows, record, view.id)
    if (row === undefined || known === undefined) return known ?? null
    // `rowOf` draws the cell of a newer row of another view: that is what they type over.
    const now = asNewest(state.rows, known, state.views)
    if (now === known || plainIn(now, spot) !== plainIn({ ...row, view: view.id }, spot))
      return known
    state = { ...state, rows: withRow(state.rows, { ...known, ...now }) }
    return now
  }
  /** As the view was told it: what is typed is compared with what was shown there, not with what another one knows. */
  function rowIn(record: string, view: string): ReadRow | null {
    return knownIn(state.rows, record, view) ?? null
  }
  /** The row a write is of, as it is shown now, whichever view asks about it (`rowOf`). */
  function rowOfWrite(id: string): ReadRow | null {
    const one = state.queue.find((other) => other.id === id)
    const known = one === undefined ? undefined : knownIn(state.rows, one.record, one.view)
    if (known === undefined) return null
    const row = asNewest(state.rows, known, state.views)
    // The person has decided over that: when its turn comes it is compared with the same row.
    if (row !== known) state = { ...state, rows: withRow(state.rows, { ...known, ...row }) }
    return row
  }
  const isAskedAt = ({ record, spot }: CellAt): boolean =>
    state.queue.some(
      (one) => one.isOverAsked === true && one.phase === 'sent' && has(one, record, spotKey(spot)),
    ) ||
    waitsIn(state, record)
      .get(pathOf(spot))
      ?.some(({ isOwn }) => isOwn) === true
  const typedAt = (at: CellAt): TypedAt => ({
    ...typedAtSpot(at),
    ...(isAskedAt(at) ? { isAsked: true } : {}),
  })
  const typedAtSpot = ({ record, spot, view, heading, stood }: CellAt): TypedAt => ({
    ...{ record, spot, view: view.id, spots: view.spots },
    ...(heading === undefined ? {} : { heading }),
    ...(stood === undefined ? {} : { stood }),
    ...(isMovedNow(state.steps, record) ? { isChanging: true } : {}),
  })

  function wakeAt(at: number): void {
    cancelWake()
    cancelWake = clock.after(Math.max(0, at - clock.now()), pump)
  }

  /** The strip over the table does it, and says what comes of it (`ruled`). */
  function askStrip(): boolean {
    const asked = rulesAsked(state)
    if (asked === null) return false
    change(rulesGoing(state, asked))
    if (undoes.get(asked.step)?.() !== true) change(rulesNotGoing(state, asked))
    return true
  }

  /** Sends what may go now. */
  function pump(): void {
    if (!isReady || isEnded()) return
    const now = clock.now()
    // What nobody has to be asked for is undone whatever keeps the others waiting.
    const worked = workedOff(state, now)
    if (worked !== state) change(worked)
    if (askStrip()) {
      pump()
      return
    }
    if (state.halted !== null) {
      // Nothing goes, but what they read has to be what there is to ask.
      if (state.halted !== 'person_changed') askOfPlaces()
      return
    }
    // The clock of the computer was set back: what is to wait until then would wait for hours.
    if (now < pumpedAt) state = unpaused(state)
    pumpedAt = now
    askOfPlaces()
    const known = folded(settledLookups(state.queue))
    if (!isSameQueue(known, state.queue)) change({ ...state, queue: known })
    // Only then: what has become known may have made a question of another name of the row (movedOn).
    const prepared = readied(state.queue, state.standing)
    if (!isSameQueue(prepared, state.queue)) change({ ...state, queue: prepared })
    if (isLeftOver(state, now)) {
      change({ ...state, halted: 'left_over' })
      return
    }
    if (now < state.restUntil) {
      wakeAt(state.restUntil)
      return
    }
    const isSilent = state.silent > 0
    if (!isAsking && !(isSilent && inFlight.length > 0)) lookUp(now)
    // Without a connection one request tries, whatever it is.
    const atOnce = isSilent ? (isAsking ? 0 : 1) : AT_ONCE
    const one = nextToGo(state.queue, { inFlight, atOnce, now, busy: judgedNow(state.steps) })
    if (one !== undefined) {
      take(one)
      pump()
      return
    }
    // Last of all: nothing waits for what something is called.
    if (!isAsking && (!isSilent || inFlight.length === 0)) askChosen()
    const later = state.queue.filter((other) => isOnItsWay(other) && other.notBefore > now)
    if (later.length > 0) wakeAt(Math.min(...later.map(({ notBefore }) => notBefore)))
  }

  /** What an answer makes of the state there is when it is told: others may have come before it. */
  type Step = (now: WriteState) => WriteState

  function lookUp(now: number): void {
    const question = nextQuestion(state.queue, (view) => state.views.get(view)?.type, now)
    const table = question === null ? undefined : state.views.get(question.view)
    if (question === null || table === undefined) return
    isAsking = true
    const done = (step: Step): void => {
      isAsking = false
      if (isEnded()) return
      change(step(state))
      pump()
    }
    void askNames(question, table).then(done, () => {
      done((last) => unanswered(last, question, { is: 'again', why: 'offline' }, clock.now()))
    })
  }

  /** What was chosen before the page was loaded, or before the rights changed, has only its id. */
  function askChosen(): void {
    const question = namesQuestion(state)
    const table = question === null ? undefined : state.views.get(question.view)
    if (question === null || table === undefined) return
    isAsking = true
    const asked = nextTurn()
    const done = (step: Step): void => {
      isAsking = false
      if (isEnded()) return
      if (asked >= state.forgottenAt) change(step(state))
      pump()
    }
    const { path, ids, isFixed } = question
    const what =
      isFixed === true ? { field: path, ids } : { field: path, for: 'write' as const, ids }
    void client.options(project, table.type, what).then(
      (found) => {
        const fate = found.ok ? null : fateOf(found)
        done((last) => {
          if (found.ok) return nameChosen(last, question, found.data)
          if (fate === null || fate.is === 'wrote' || fate.is === 'clash') return last
          return chosenUnnamed(last, question, fate, clock.now())
        })
      },
      () => {
        done((last) => chosenUnnamed(last, question, { is: 'again', why: 'offline' }, clock.now()))
      },
    )
  }

  /** Whom the texts mean, and of a company whether others will see the record. */
  async function askNames(question: LookupQuestion, { type }: WriteView): Promise<Step> {
    const { path, texts } = question
    if (texts.length > 0) {
      const resolve = texts.map(({ text, with: row }) => ({ text, with: row }))
      const found = await client.resolve(project, type, { field: path, person, resolve })
      if (!found.ok) return withoutAnswer(question, found)
      const { data } = found
      if (unsharedOf(resolvedNames(state, question, data).queue, question).length === 0)
        return (last) => resolvedNames(last, question, data)
      if (!isEnded()) change(resolvedNames(state, question, data))
    }
    const ids = [...new Set(unsharedOf(state.queue, question))]
    if (ids.length === 0) return (last) => last
    const kinds = await client.options(project, type, { field: path, for: 'write', ids })
    return kinds.ok
      ? (last) => sharedNames(last, question, kinds.data)
      : withoutAnswer(question, kinds)
  }
  function withoutAnswer(question: LookupQuestion, failure: ApiResult<never>): Step {
    const fate = fateOf(failure)
    if (fate.is === 'wrote' || fate.is === 'clash') return (last) => last
    return (last) => unanswered(last, question, fate, clock.now())
  }

  /** Also of what goes with it. Of a cell with several links the request says which come and which go: those that are not seen stay. */
  function withEdits(one: Pending, row: ReadRow | null): Pending['cells'] {
    if (one.kind === 'create') return toBeSent(state.queue, one)
    const all = withEmptied(one, (spot) => (row === null ? '' : plainIn(row, spot)))
    return all.map((cell) => {
      const { spot, value, links = [], isChange = false, drops } = cell
      const agreed = drops === undefined ? {} : { drops }
      if (spot.many !== true || spot.link !== true || value === undefined) return cell
      const isKnown = row !== null && isTold(row, [cell])
      if (isChange) {
        // Not known: the server refuses it and says what stands there (`decide`).
        const now = isKnown ? linksAt(row.values, spot) : []
        return { ...cell, edit: { ...ownLinkEdit(value, links, now), ...agreed } }
      }
      const edit = linkEdit(value, isKnown ? linksAt(row.values, spot) : links)
      // Nothing to add and nothing to take out says nothing of the text there: that it goes is said of the whole.
      const isEmptied = value === null && edit.remove.length === 0 && isUnderText(row, spot)
      return isEmptied ? cell : { ...cell, edit: { ...edit, ...agreed } }
    })
  }

  /** Its turn has come: compared with what is known of the record, unless it was on its way before. */
  function take(one: Pending): void {
    const mine = nextTurn()
    if (one.kind === 'revert') {
      // Asked before and given up: what is known by now may have it already, and is not what it went over.
      const over = (): number => (one.request === null ? versionBefore(state, one) : 0)
      const version = one.phase === 'sent' ? undefined : over()
      const request =
        version === undefined ? one.request : { id: one.request?.id ?? newId(), version }
      const going: Pending = { ...one, phase: 'sent', request }
      inFlight = [...inFlight, going]
      change({
        ...state,
        queue: state.queue.map((other) => (other.id === one.id ? going : other)),
      })
      void sendUndo(going, mine)
      return
    }
    if (one.phase === 'sent') {
      void send(one, mine)
      return
    }
    const decision = decide(one, rowIn(one.record, one.view), state.own)
    if (decision.is === 'drop') {
      const queue = stoodAlready(state.queue, one)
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
    const cells = withEdits(one, rowIn(one.record, one.view))
    const going: Pending = { ...one, phase: 'sent', request, cells }
    // In flight first: a listener that writes is not to send anything twice.
    inFlight = [...inFlight, going]
    change({ ...state, queue: sent(state.queue, going, request) })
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
    const written = cells.flatMap(
      ({ spot, value = null, edit, drops, heading, isFixed, isPreset }) =>
        isFixed === true ||
        isPreset === true ||
        (kind === 'create' && value === null && spot.link === true)
          ? []
          : [{ spot, value, edit, drops, heading }],
    )
    const { type, columns } = table
    const frame = { requestId: request.id, person, columns }
    return kind === 'create'
      ? client.createRecord(project, type, { ...frame, id: record, values: changesOf(written) })
      : client.updateRecord(project, type, record, {
          ...{ ...frame, version: request.version, changes: changesOf(written), proposes: true },
        })
  }

  /** No answer in time, or none at all, is as when there is no connection. */
  function answerTo<T>(asked: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
    const none = {
      ok: false,
      error: { code: 'network_error', fields: [], retryAfterSeconds: null },
    } as const
    return new Promise((resolve) => {
      const cancel = clock.after(ANSWER_WITHIN_MS, () => {
        resolve(none)
      })
      asked()
        .catch(() => none)
        .then((result) => {
          cancel()
          resolve(result)
        }, resolve)
    })
  }

  async function send(one: Pending, mine: number): Promise<void> {
    inFlight = [...inFlight.filter(({ id }) => id !== one.id), one]
    const result = await answerTo(() => ask(one))
    const isAskedAgain =
      result.ok && result.data.replayed === true && (result.data.proposed ?? []).length > 0
    inFlight = inFlight.filter(({ id }) => id !== one.id)
    if (isEnded()) return
    // Not there: left meanwhile, with all the others. What was typed since has waited for the way.
    const now = state.queue.find(({ id }) => id === one.id)
    if (now !== undefined) {
      const at = { now: clock.now(), turn: mine, end: nextTurn() }
      change(answered(state, now, fateOf(result), at))
    }
    // It says what was asked for then, whatever has become of that since.
    if (isAskedAgain) void readWaits(one)
    pump()
  }

  /** Nothing of it is in the record: it is no undoing of an operation. */
  async function sendBack(one: Pending, ids: readonly string[], mine: number): Promise<void> {
    const type = state.views.get(one.view)?.type
    const answer = await withdrawn(type, one.record, ids)
    inFlight = inFlight.filter(({ id }) => id !== one.id)
    if (isEnded()) return
    const now = state.queue.find(({ id }) => id === one.id)
    const press = state.steps.presses.find(({ id }) => id === one.revert?.press)
    const step = state.steps.all.find(({ id }) => id === press?.step)
    if (now !== undefined && press !== undefined && step !== undefined) {
      const at = { now: clock.now(), turn: mine, end: nextTurn() }
      change(withdrawAnswered(state, now, { press, step }, answer, at))
    } else if (now !== undefined)
      change({ ...state, queue: state.queue.filter((other) => other !== now) })
    pump()
  }
  /** Of one that was replaced meanwhile the server says the same as of one that waited: what waits now is asked for. */
  async function withdrawn(
    type: string | undefined,
    record: string,
    ids: readonly string[],
  ): Promise<TakenBack> {
    const result = await answerTo(async () => {
      if (type === undefined) throw new Error('something is taken back where nothing waits')
      return client.proposals.withdraw(project, type, { person, ids })
    })
    const [end, asked] = [nextTurn(), nextTurn()]
    if (type === undefined || !result.ok || result.data.withdrawn.length === 0)
      return { result, found: null, end, turn: asked }
    return { result, found: await waitingIn(type, record), end, turn: asked }
  }
  /** Of one record there are never more than one answer has (200); null: nobody could say. */
  async function waitingIn(type: string, record: string): Promise<TakenBack['found']> {
    const asked = { recordIds: [record], status: 'open' } as const
    const now = await answerTo(() => client.proposals.list(project, type, asked))
    return now.ok ? now.data.proposals : null
  }
  async function readWaits({ view, record }: Pending): Promise<void> {
    const type = state.views.get(view)?.type
    const asked = nextTurn()
    const found = type === undefined ? null : await waitingIn(type, record)
    if (found !== null && !isEnded()) change(waitsRead(state, [record], found.map(waitsOf), asked))
  }

  async function sendUndo(one: Pending, mine: number): Promise<void> {
    const { withdraws } = one.revert ?? {}
    if (withdraws !== undefined) return sendBack(one, withdraws, mine)
    const result = await answerTo((): Promise<ApiResult<RevertedOperation>> => {
      const reversal = reversalOf(state, one, person)
      if (reversal === null) throw new Error('an undoing without its operation')
      return client.revertOperation(project, reversal.operation, reversal.asked)
    })
    inFlight = inFlight.filter(({ id }) => id !== one.id)
    if (isEnded()) return
    const now = state.queue.find(({ id }) => id === one.id)
    if (now !== undefined) {
      const at = { now: clock.now(), turn: mine, end: nextTurn() }
      change(undoAnswered(state, now, result, at))
    }
    pump()
  }

  async function judge({
    view,
    row,
    path,
    rule,
    isApproved,
    heading,
    name,
  }: Judgement): Promise<void> {
    if (snapshot.judgeable(row.id) !== null) return
    const { id: record, version } = row
    const last = unheard
    const isSame =
      last?.record === record &&
      last.version === version &&
      last.judged.path === path &&
      last.judged.rule === rule &&
      last.judged.isApproved === isApproved
    const asked: Asked = {
      ...{ id: isSame ? last.id : newId(), view: view.id, record, version, name },
      judged: { path, rule, isApproved, heading },
    }
    const mine = nextTurn()
    const seen = read({ ...withView(view), linking: stillToBeTold() }, { ...row, view: view.id }, 0)
    change(approvalAsked(seen, asked))
    const { type, columns } = state.views.get(view.id) ?? view
    const result = await answerTo(() =>
      client.judgeDoubt(project, type, record, {
        ...{ requestId: asked.id, person, columns, version, rule, path, approved: isApproved },
      }),
    )
    if (isEnded()) return
    unheard = !result.ok && fateOf(result).is === 'again' ? asked : null
    change(
      approvalAnswered(state, asked, result, { now: clock.now(), turn: mine, end: nextTurn() }),
    )
    pump()
  }

  const isAskedOfPlace = (id: string): boolean =>
    state.queue.some((one) => one.id === id && one.trouble?.code === 'place_renamed')

  const begin = (kept: Kept): void => {
    const { queue, views, unreadable: broken } = isLeft ? NOTHING_KEPT : kept
    isReady = true
    unreadable = broken
    // What was typed since the page is there came after it.
    change({
      ...state,
      queue: [...leftFor(queue, state.standing), ...state.queue],
      views: new Map([
        ...views,
        ...[...state.views].map(([id, view]) => [id, joined(views.get(id), view)] as const),
      ]),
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
      // Also when nothing of it is known here: what another view writes is to be told to it.
      const { names } = state
      state = withView(view)
      const isNamedAnew = names !== state.names
      const ids = new Set([
        ...[...state.rows.values()].map(({ id }) => id),
        ...state.queue.map(({ record }) => record),
        // Before a record is deleted it is said whether this person can bring it back, and what it is called; and of
        // each that is undone, over which version.
        ...state.steps.all.map(({ record }) => record),
        ...state.deleted.keys(),
        ...state.closed.keys(),
      ])
      const known = rows.filter(({ id }) => ids.has(id))
      if (known.length === 0) {
        if (isNamedAnew) {
          change(state)
          pump()
        }
        return
      }
      const told = (all: WriteState, row: SeenRow): WriteState => {
        const now = asNewest(all.rows, { ...row, view: view.id }, all.views)
        return found(reread(read(all, now, asked), now, asked), row.id, asked)
      }
      change(known.reduce(told, state))
      if (isNamedAnew) pump()
    },
    changedSince: (since) =>
      new Set([
        ...state.saved.filter((one) => one.turn > since).map(({ record }) => record),
        ...state.queue.filter(({ phase }) => phase === 'sent').map(({ record }) => record),
      ]),
    returnedSince: (view, since) =>
      state.saved
        .filter((one) => one.turn > since && one.isBackIn === view)
        .map(({ record }) => record)
        // Undone, or deleted by somebody else since: it is not missing any more.
        .filter((record) => !state.deleted.has(record)),
    whom: ({ type }, asked) =>
      client.resolve(project, type, { ...asked, person }).then(
        (found) => (found.ok ? found.data : null),
        () => null,
      ),
    open: untilEnd((at) => {
      const row = lookAt(at)
      change({ ...state, queue: opened(state.queue, typedAt(at), row, fresh()) })
    }),
    // Kept when the page is left (flush): not with every letter.
    type: untilEnd((text) => {
      state = { ...state, queue: typedInto(state.queue, text) }
      snapshot = seenOf(state, unreadable)
    }),
    close: untilEnd((view) => {
      change({ ...state, queue: withoutBox(state.queue, view) })
    }),
    leave: untilEnd((view) => {
      change({ ...state, queue: withoutOpen(state.queue, view) })
    }),
    write: untilEnd((at, value) => {
      const row = lookAt(at)
      typedInCell(put(state.queue, typedAt(at), value, row, fresh()), at)
    }),
    lookUp: untilEnd((at, name) => {
      const row = lookAt(at)
      typedInCell(put(state.queue, typedAt(at), name, row, fresh()), at)
    }),
    refuse: untilEnd((at, text, trouble, change_ = {}) => {
      const row = lookAt(at)
      typedInCell(
        put(state.queue, typedAt(at), { ...change_, text }, row, { ...fresh(), trouble }),
        at,
      )
    }),
    create: untilEnd(({ view, record }, cells) => {
      state = withView(view)
      const next = opening(state.queue, { record, view: view.id }, cells, fresh())
      typedWhole(next, openingOf(next, record))
    }),
    begin: untilEnd(({ view, record }, { cells, waits, info }) => {
      const before = seenThere(state.queue, state.standing)
      state = { ...withView(view), standing: record }
      const own = waits.map((one) => ({ ...one, id: newId() }))
      const row = { cells, waits: own, info }
      // They are in this one from now on: the one before may be opened.
      typed(leftFor(begun(before, { record, view: view.id }, row, fresh()), record))
    }),
    stand: untilEnd((record) => {
      if (state.standing === record) return
      const before = seenThere(state.queue, state.standing)
      state = { ...state, standing: record }
      typed(leftFor(before, record))
    }),
    fillOnPage: untilEnd((record) => {
      typed(ofPage(seenThere(state.queue, record), record))
    }),
    accept: untilEnd((record) => {
      const next = accepted(state.queue, record, clock.now())
      typedWhole(next, openingOf(next, record))
    }),
    discard: untilEnd((record) => {
      typed(discarded(state.queue, record))
    }),
    retry: untilEnd((id) => {
      const next = isAskedOfPlace(id)
        ? agreedToPlaces(state.queue, id, places(), clock.now())
        : retried(state.queue, id, clock.now(), rowOfWrite(id))
      typedWhole(next, id)
    }),
    insist: untilEnd((id) => {
      const next = isAskedOfPlace(id)
        ? agreedToPlaces(state.queue, id, places(), clock.now())
        : insisted(state.queue, id, rowOfWrite(id), clock.now())
      typedWhole(next, id)
    }),
    emptyBeside: untilEnd((id, spots) => {
      typedWhole(emptiedBeside(state.queue, id, spots, rowOfWrite(id), clock.now()), id)
    }),
    drop: untilEnd((id) => {
      // With its last cell gone nobody has begun the row any more.
      typed(withoutUnbegun(dropped(state.queue, id), state.standing))
    }),
    undo: untilEnd((view) => {
      press(view, 'undo')
    }),
    redo: untilEnd((view) => {
      press(view, 'redo')
    }),
    answer: untilEnd((id, isYes) => {
      const next = questionAnswered(state, { id, isYes, now: clock.now() })
      if (next === state) return
      change(next)
      pump()
    }),
    ruled: untilEnd((view, news, undo) => {
      const isNew = news.is === 'applying'
      if (isNew) undoes = new Map([...undoes, [news.id, undo]])
      const next = ruled(state, view, news)
      if (next !== state) change(isNew ? { ...next, linking: stillToBeTold() } : next)
    }),
    bound: untilEnd((step, isThere, kind) => {
      const steps = isThere ? boundStep(state.steps, step, kind) : withoutStep(state.steps, step.id)
      if (steps !== state.steps) change({ ...state, steps, notice: null })
    }),
    added: untilEnd((record) => {
      change({ ...state, steps: addedStep(state.steps, { ...record, id: newId() }), notice: null })
    }),
    removed: untilEnd((record, asked) => {
      moved(record, asked, removed)
    }),
    notRemoved: untilEnd((record, asked) => {
      moved({ ...record, operation: null }, asked, notRemoved)
    }),
    restored: untilEnd(({ row, ...record }, asked) => {
      moved(record, asked, (now, back, at) => restored(now, { ...back, row }, at))
    }),
    notReturned: untilEnd((record, asked) => {
      moved({ ...record, operation: null }, asked, notReturned)
    }),
    changed: untilEnd((record, asked) => {
      moved({ ...record, operation: null }, asked, changedInWindow)
    }),
    judge: untilEnd((judgement) => {
      void judge(judgement)
    }),
    foundDeleted: untilEnd((record, asked) => {
      const at = { now: clock.now(), end: nextTurn() }
      change(foundDeleted(state, record, at, asked && { ...asked, id: newId() }))
      pump()
    }),
    seek: untilEnd((asked, told) => {
      const { id, now } = fresh()
      const { queue, ids, cells } = soughtAgain(state, asked, now)
      const steps = placedAgain(state.steps, queue, ids)
      change({ ...state, queue, steps, notice: null, linking: { ...told, id, cells } })
      pump()
    }),
    openedUnseen: untilEnd((key, told) => {
      const linking = { ...told, id: newId(), cells: [] }
      change({ ...state, unopened: new Set([...state.unopened, key]), linking })
    }),
    forgetRead: () => {
      change(forgotten(state, nextTurn()))
      pump()
    },
    dismiss: (record) => {
      const left = [...state.meanwhile].filter(([id]) => id !== record)
      change({ ...state, meanwhile: new Map(left) })
    },
    sawWaiting: (records, found, turn) => {
      change(waitsRead(state, records, found, turn))
    },
    withdraw: untilEnd(({ view, ...asked }) => {
      // At once, and not with the answer: a press on "Undo" would go past it to what is older.
      const step = newId()
      const next = withView(view)
      const steps = boundStep(next.steps, { id: step, view: view.id }, 'withdrawal')
      change({ ...next, steps, notice: null, told: null })
      void withdrawn(view.type, asked.record, [asked.id]).then((answer) => {
        if (isEnded()) return
        change(takenBack(state, { ...asked, view: view.id, step }, answer, nextTurn()))
      })
    }),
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
      const { saved, savedAt, forgottenAt, deleted, own, outdated, views, names } = state
      const { asked, waiting, askedAt } = state
      const halted = isEnded() ? 'ended' : null
      const steps = writtenSteps(state.steps)
      const kept = { saved, savedAt, forgottenAt, deleted, own, outdated, views, names }
      change({ ...NOTHING, ...kept, asked, waiting, askedAt, halted, steps })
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
