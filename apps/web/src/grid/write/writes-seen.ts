import { spotKey, type CellSpot } from './cell-spot.ts'
import {
  heldBy,
  isBegun,
  isCarriedOnly,
  isDraft,
  isStuck,
  isSuspended,
  isToldOf,
  missingIn,
  troubledCells,
  typedCells,
  type Draft,
} from './drafts.ts'
import type { Marked } from '../marks/marks.ts'
import { waitsIn, type Waits } from './asked.ts'
import { foundBeside } from './found-beside.ts'
import { isAwaited, type Gives } from './given.ts'
import { emptiedBy } from './goes-with.ts'
import { isApart } from './gone-cells.ts'
import {
  asNewest,
  knownBeside,
  knownIn,
  newestVersion,
  type KnownRow,
  type Meanwhile,
} from './known-rows.ts'
import { ownSince } from './own-changes.ts'
import { groundsOf, heldUp, isSameBeside, type Beside, type Lookup } from './lookup.ts'
import { lastOf } from './pending-fate.ts'
import {
  has,
  isAt,
  isOnItsWay,
  isReverting,
  isTold,
  mayChange,
  plainIn,
  type Pending,
  type PendingCell,
  type Queue,
  type ReadRow,
  type Trouble,
} from './pending.ts'
import { isUnread, renamedTo } from './renamed-places.ts'
import type { Label } from '../types.ts'
import { pressesIn, undoSeen, type UndoSeen } from './undoing.ts'
import { isBroughtBack, isMovedNow, NO_STEPS, type Steps, type WindowDid } from './steps.ts'
import { besideNow, isNotFound, linkingSeen, type LinkingSeen } from './sought.ts'
import type { OpenedRow, SavedWrite, WriteState, WriteWarning } from './write-state.ts'

// What the table is told of the writes (decision 0024, section 4): what to draw over the rows that were
// read, and what the line under the table and the list of problems say.

const NOTHING_WAITS: Pick<WriteState, 'waiting' | 'asked'> = {
  ...{ waiting: new Map(), asked: new Map() },
}

export type SeenRow = Omit<ReadRow, 'view'>

/** What is drawn over the value that was read. */
export interface DrawnCell extends Pick<
  PendingCell,
  'text' | 'value' | 'shown' | 'beside' | 'heading' | 'row' | 'links' | 'isChange'
> {
  /** The write, for `retry`, `insist` and `drop`. */
  readonly id: string
  /** `waiting`: there is no connection, or nothing goes at the moment. */
  /** `draft`: of a new row, which is not opened before the person has left it. */
  readonly state: 'saving' | 'waiting' | 'refused' | 'asked' | 'draft'
  readonly since: number
  /** One of the list was taken: `text` is only what was typed to find it. */
  readonly isChosen?: true
  /** Of a write with several cells: this one is as it was when it was typed; another one was changed. */
  readonly isAsBefore?: true
  /** It waits for another cell of its row, which will not be saved by itself. */
  readonly isHeldUp?: true
  /** Of a new row: it came along from the row before. */
  readonly isCarried?: true
  /** Its column is gone, or closed to this person (gone-cells.ts): no row waits for it. */
  readonly isApart?: true
  /** It is the row that is not saved, by what is said of this cell: `id` is of all of it. */
  readonly isOfRow?: true
  /** It was sent and given up without an answer: it may be written. */
  readonly isUnsure?: true
  /** Of a text the server is still to look up. */
  readonly look?: Lookup
  /** With `links`: whom a cell with several names. */
  readonly parts?: Lookup['parts']
  /** Of a linked record: what it gives to a new row, as far as that is known. */
  readonly gives?: Gives
  /** What its place is called now, where that is another name than the one it was typed under. */
  readonly renamedTo?: Label
  /** It is called something else, and nobody here has read what: there is nothing to agree to yet. */
  readonly isUnread?: true
  /** Of a name the server knows no record of. */
  readonly notFound?: NotFound
  readonly trouble: Trouble | null
}
export interface NotFound {
  /** What it was looked for beside. */
  readonly beside: Beside
  /** Whether that stands there still; null: nobody can say yet. */
  readonly isStill: boolean | null
}

/** A write that was not saved and will not be by itself. */
export interface Problem extends Pick<
  Pending,
  'id' | 'kind' | 'record' | 'view' | 'number' | 'trouble'
> {
  readonly cells: readonly (DrawnCell & { readonly spot: CellSpot })[]
  /** Of the record, as far as its table is known. */
  readonly type: string | undefined
}

/** A row under the table: one that is typed, or a record that was opened from it. */
export interface NewRowSeen {
  readonly record: string
  readonly view: string
  readonly place: number
  /** Null: it is no record yet. Else when the answer came, counted with the questions of the lists. */
  readonly openedAt: number | null
  /** A list that was asked for in between does not have it. */
  readonly away: NonNullable<OpenedRow['away']>
  /** As it was read last; null: it was not. */
  readonly row: KnownRow | null
  /** Of one that is no record yet, and of one that this person does not see: what was typed. */
  readonly cells: Pending['cells']
  /** Of a record: the links it was opened with that give something to a new row (given.ts). */
  readonly gave?: Pending['cells']
  /** Something was typed into it, or its number was taken as it is. */
  readonly isBegun: boolean
  /** Its opening is on its way: it cannot be left any more. */
  readonly isSent: boolean
  /** Of one that is no record yet: what it cannot do without and does not have, also before the person has left it. */
  readonly missing: readonly CellSpot[]
}

export interface WritesSeen {
  /** Records into which something was typed that is not saved yet: of the others there is nothing to draw. */
  readonly unsettled: ReadonlySet<string>
  readonly cellAt: (record: string, spot: CellSpot) => DrawnCell | undefined
  /** What was typed there before the last text, and is still to be saved: with that text gone it stands there. */
  readonly beneath: (record: string, spot: CellSpot) => PendingCell | undefined
  /** All that was typed there and is still to be saved, one after the other. */
  readonly typedInto: (record: string, spot: CellSpot) => readonly PendingCell[]
  /** The row as it is known now: an older answer does not undo what a write has shown. */
  readonly rowOf: <R extends SeenRow>(row: R, view: string) => R
  /** As it was read last, in the view or in another one of its type on the page; null: in none. */
  readonly known: (record: string, view: string) => SeenRow | null
  /** The type of the records of a view; undefined: nobody has used it yet. */
  readonly typeOf: (view: string) => string | undefined
  /** Whatever the table shows now: a row that a filter has taken away is still here. */
  readonly problems: readonly Problem[]
  /** In the order they were begun in, of every table. */
  readonly newRows: readonly NewRowSeen[]
  /** New rows that are not saved, and will not be by themselves: by their records. */
  readonly stuckRows: ReadonlySet<string>
  /** Of rows that were filled in on a page of their own: the cells they wait for, with nothing in them or wrong. */
  readonly heldBy: ReadonlyMap<string, readonly CellSpot[]>
  /** The same as `stuckRows` with the row the person is still in: it would be, were they to leave the table now. */
  readonly halfRows: ReadonlySet<string>
  /** Cells that wait to be saved; without those that wait for another cell to be put right. */
  readonly waiting: number
  readonly heldUp: number
  /**
   * Cells that would be lost with the page; those of `problems` and the open one too, and a change that was asked for in
   * a window that has gone: it may still be refused.
   */
  readonly unsaved: number
  readonly isOffline: boolean
  readonly halted: WriteState['halted']
  readonly savedAt: number | null
  /** What waits for a yes by what was done here (asked.ts). */
  readonly asked: WriteState['asked']
  readonly told: WriteState['told']
  readonly askedAt: number
  /** What waits for a yes in the record, by the path of its column. */
  readonly waitsIn: (record: string) => ReadonlyMap<string, readonly Waits[]>
  /** As far as it is known here something waits. */
  readonly hasWaiting: boolean
  readonly saved: readonly SavedWrite[]
  readonly meanwhile: ReadonlyMap<string, Meanwhile>
  readonly warnings: ReadonlyMap<string, readonly WriteWarning[]>
  /** Records this person no longer sees, by what they wrote. */
  readonly closed: ReadonlySet<string>
  /** Records that are in the bin, as far as this page knows: they stay in their place until the list is read again. */
  readonly deleted: ReadonlyMap<string, number>
  /** Writes of an earlier version of the page that could not be read. */
  readonly unreadable: number
  /** What can be undone and done again in the table. */
  readonly undoIn: (view: string) => UndoSeen
  /** What became of a number that was looked up again for all who wait for it (sought.ts). */
  readonly linking: LinkingSeen | null
  readonly unopened: ReadonlySet<string>
  /** Another number: a column of a table is gone, and nothing that is listed says so. */
  readonly outdated: number
  /** Something in the cell is being undone, or done again: what it shows may not stand there any more. */
  readonly isUndoing: (record: string, spot: CellSpot) => boolean
  /**
   * Why a window may not delete the record now; null: it may. `saving`: something in it is on its way or is being
   * undone, or another window has asked the same or to bring it back; `unsaved`: it will not be saved by itself, and the person has to settle it first. A press is not kept until
   * then: they would delete what they have not seen.
   */
  readonly heldFrom: (record: string) => 'saving' | 'unsaved' | null
  /** Why none of its values can be said to be right now (store.judge); null: they can. */
  readonly judgeable: (record: string) => 'saving' | 'unsaved' | null
  /** This person has brought the record back, by what they did with it last. */
  readonly isBroughtBack: (record: string) => boolean
  /** So many records are to come back that were asked for in a window that has gone. */
  readonly returning: number
  /** An undoing in the record has no answer yet: any of its cells may change with it. */
  readonly mayChange: (record: string) => boolean
  /** Nothing stands there yet: a linked record that is looked up may bring something. */
  readonly isAwaited: (record: string, spot: CellSpot) => boolean
}

function isAsBefore(
  { record, view, cells }: Pending,
  cell: PendingCell,
  { rows }: WriteState,
): boolean {
  if (cells.length < 2) return false
  const row = knownIn(rows, record, view)
  return row !== undefined && isTold(row, [cell]) && cell.bases.includes(plainIn(row, cell.spot))
}

const drawn = (
  one: Pending,
  cell: PendingCell,
  state: WriteState,
  held: ReadonlySet<string>,
): DrawnCell => {
  const { text, value, shown, look, heading, row, links, isChange } = cell
  const { id, at, trouble, tries } = one
  const gives = look?.parts[0]?.gives
  const { beside } = one.kind === 'create' ? cell : foundBeside(cell, groundsOf(one))
  const type = state.views.get(one.view)?.type
  const place = renamedTo(state.names, type, cell)
  const isUntold = trouble?.code === 'place_renamed' && isUnread(state.names, type, one)
  const isHeldUp = held.has(id)
  const isHeld =
    isHeldUp || state.halted !== null || (state.silent > 0 && one.phase !== 'listed') || tries > 0
  const listedAs = trouble?.asks === undefined ? 'refused' : 'asked'
  return {
    ...{ id, text, trouble, since: at },
    ...(value === undefined ? {} : { value }),
    ...(shown === undefined ? {} : { shown }),
    ...(look?.isChosen === true ? { isChosen: true } : {}),
    ...(beside === undefined ? {} : { beside }),
    ...(isHeldUp ? { isHeldUp } : {}),
    ...(heading === undefined ? {} : { heading }),
    ...(row === undefined ? {} : { row }),
    ...(place === undefined ? {} : { renamedTo: place }),
    ...(isUntold ? { isUnread: true } : {}),
    ...(isApart(one) ? { isApart: true } : {}),
    ...(look === undefined || value !== undefined ? {} : { look }),
    ...(links === undefined ? {} : { links, parts: look?.parts ?? [] }),
    ...(isChange === undefined ? {} : { isChange }),
    ...(one.phase === 'listed' && one.request !== null ? { isUnsure: true } : {}),
    ...(gives === undefined ? {} : { gives }),
    ...(isAsBefore(one, cell, state) ? { isAsBefore: true } : {}),
    ...(isNotFound(one) ? { notFound: notFoundIn(state, one) } : {}),
    state: one.phase === 'listed' ? listedAs : isHeld ? 'waiting' : 'saving',
  }
}

function notFoundIn(state: WriteState, one: Pending): NotFound {
  const beside = groundsOf(one)
  const now = besideNow(state, one)
  return { beside, isStill: now === null ? null : isSameBeside(now, beside) }
}

/** Of a new row: whether the person has to look at it, and what is missing in it by then. */
interface RowState {
  readonly one: Draft
  readonly isTold: boolean
  readonly isBegun: boolean
  readonly missing: ReadonlySet<string>
  readonly troubles: ReadonlyMap<string, Trouble>
}

function rowStates({ queue, views }: WriteState): ReadonlyMap<string, RowState> {
  const states = queue.filter(isDraft).map((one): readonly [string, RowState] => {
    const isTold = isToldOf(queue, one)
    const spots = views.get(one.view)?.spots ?? []
    const troubles = troubledCells(one, spots).map(
      ({ spot, trouble }) => [spotKey(spot), trouble] as const,
    )
    const missing = isTold && one.phase === 'draft' ? missingIn(queue, one) : []
    return [
      one.record,
      {
        ...{ one, isTold, isBegun: isBegun(queue, one) },
        ...{ missing: new Set(missing.map(spotKey)), troubles: new Map(troubles) },
      },
    ]
  })
  return new Map(states)
}

/** A cell of a new row; undefined: there is nothing to say of it. */
function drawnInRow(
  { one, missing, troubles }: RowState,
  spot: CellSpot,
  state: WriteState,
): DrawnCell | undefined {
  const key = spotKey(spot)
  const cell = one.cells.find((other) => isAt(other, key))
  const trouble = troubles.get(key) ?? (missing.has(key) ? REQUIRED : undefined)
  const isHidden = cell === undefined || isSuspended(state.queue, one, cell)
  if (trouble !== undefined) {
    const now = isHidden ? NOTHING_IN_IT : drawn(one, cell, state, NOBODY)
    return { ...now, id: one.id, since: one.at, trouble, state: 'refused', isOfRow: true }
  }
  if (isHidden) return undefined
  const said = drawn(one, cell, state, NOBODY)
  // Of a row on its way one cell says so: its number.
  const isSign =
    isOnItsWay(one) && one.draft.number !== null && isAt(cell, spotKey(one.draft.number))
  return {
    ...{ ...said, trouble: null },
    ...(cell.isCarried === true && cell.isFixed !== true ? { isCarried: true } : {}),
    state: isSign ? said.state : 'draft',
  }
}
const REQUIRED: Trouble = { code: 'required' }
const NOTHING_IN_IT = { text: '', value: null }
const NOBODY: ReadonlySet<string> = new Set()

function drawnAt(
  state: WriteState,
  states: ReadonlyMap<string, RowState>,
  held: ReadonlySet<string>,
  record: string,
  spot: CellSpot,
): DrawnCell | undefined {
  const { queue } = state
  const key = spotKey(spot)
  const row = states.get(record)
  const updates = row === undefined ? queue : queue.filter(({ kind }) => kind === 'update')
  const one = lastOf(updates, record, key)
  const cell = one?.cells.find((other) => isAt(other, key))
  if (one === undefined || cell === undefined) {
    const instead = emptiedBy(queue, record, key)
    if (instead !== undefined) {
      const { by, cell: next } = instead
      return { ...drawn(by, { ...next, bases: [''] }, state, held), trouble: null, state: 'draft' }
    }
    return row === undefined ? undefined : drawnInRow(row, spot, state)
  }
  if (!isCarriedOnly(one)) return drawn(one, cell, state, held)
  // It came along, and what it came along with is another one now.
  if (row === undefined || isSuspended(queue, row.one, cell)) return undefined
  const said = drawn(one, cell, state, held)
  return { ...said, state: one.phase === 'listed' ? said.state : 'draft', isCarried: true }
}

const typedInto = (queue: Queue, record: string, key: string): readonly PendingCell[] =>
  queue
    .filter((one) => one.kind === 'update' && one.record === record && isOnItsWay(one))
    .flatMap(({ cells }) => cells.filter((cell) => isAt(cell, key)))

function beneathIn(queue: Queue, record: string, key: string): PendingCell | undefined {
  const waiting = queue.filter(
    (one) => one.kind === 'update' && isOnItsWay(one) && !isCarriedOnly(one),
  )
  return lastOf(waiting, record, key)?.cells.find((cell) => isAt(cell, key))
}

function problemOf(
  one: Pending,
  row: RowState | undefined,
  state: WriteState,
  held: ReadonlySet<string>,
): Problem | null {
  const { id, kind, record, view, trouble, phase, cells } = one
  const number = one.number === undefined ? {} : { number: one.number }
  const said = {
    ...{ id, kind, record, view, ...number, trouble },
    type: state.views.get(view)?.type,
  }
  if (kind === 'revert') return null
  // What came along is nobody's yet in a row that will go again without a word.
  if (row?.isBegun === false && isCarriedOnly(one)) return null
  // Nor what goes with the drawing before, where another one is typed by now: it is not on the screen either.
  if (
    row !== undefined &&
    isCarriedOnly(one) &&
    cells.every((cell) => isSuspended(state.queue, row.one, cell))
  )
    return null
  if (row === undefined || kind !== 'create')
    return phase !== 'listed'
      ? null
      : {
          ...said,
          cells: cells.map((cell) => ({ ...drawn(one, cell, state, held), spot: cell.spot })),
        }
  if (!row.isTold) return null
  const spots = new Map(
    [
      ...one.cells.map(({ spot }) => spot),
      ...row.one.draft.needs,
      ...(state.views.get(view)?.spots ?? []),
    ].map((spot) => [spotKey(spot), spot] as const),
  )
  const wrong = [...new Set([...row.troubles.keys(), ...row.missing])].flatMap((key) => {
    const spot = spots.get(key)
    const cell = spot === undefined ? undefined : drawnInRow(row, spot, state)
    return spot === undefined || cell === undefined ? [] : [{ ...cell, spot }]
  })
  return wrong.length === 0 ? null : { ...said, cells: wrong }
}

function newRowsOf({ queue, rows, opened }: WriteState): readonly NewRowSeen[] {
  const drafts = queue.filter(isDraft).map((one): NewRowSeen => ({
    ...{ record: one.record, view: one.view, place: one.draft.place, openedAt: null, row: null },
    away: [],
    ...{ cells: one.cells, isSent: one.request !== null, isBegun: isBegun(queue, one) },
    missing: missingIn(queue, one),
  }))
  const records = opened.map(
    ({ record, view, place, turn, cells, gave, away = [] }): NewRowSeen => ({
      ...{ record, view, place, openedAt: turn, away, row: knownIn(rows, record, view) ?? null },
      ...{ cells, isSent: true, isBegun: true, missing: [] },
      ...(gave === undefined ? {} : { gave }),
    }),
  )
  return [...records, ...drafts].toSorted((a, b) => a.place - b.place)
}

/** Its cells are counted with what was typed into them after it. */
const isTypedAgain = (queue: Queue, at: number): boolean => {
  const one = queue[at]
  if (one?.kind !== 'update') return false
  const later = queue.slice(at + 1).filter(isOnItsWay)
  return one.cells.every(({ spot }) => later.some((other) => has(other, one.record, spotKey(spot))))
}

function heldFrom(
  { queue, steps }: { readonly queue: Queue; readonly steps: Steps },
  held: ReadonlySet<string>,
  record: string,
): ReturnType<WritesSeen['heldFrom']> {
  const of = ({ id, kind, phase, isTouched }: Pending): 'saving' | 'unsaved' | null => {
    // Given up without an answer it waits for nothing: the version says whether it was done.
    if (kind === 'revert') return phase === 'listed' ? null : 'saving'
    if (phase === 'box') return isTouched === true ? 'unsaved' : null
    return phase === 'listed' || phase === 'draft' || held.has(id) ? 'unsaved' : 'saving'
  }
  const all = queue.filter((one) => one.record === record).map(of)
  if (all.includes('unsaved')) return 'unsaved'
  return all.includes('saving') || isMovedNow(steps, record) ? 'saving' : null
}

/** Undefined where the row had some and has none now. */
const marksOf = ({ texts, doubts, approved }: Marked, before: SeenRow): Marked => ({
  ...(texts === undefined && before.texts === undefined ? {} : { texts }),
  ...(doubts === undefined && before.doubts === undefined ? {} : { doubts }),
  ...(approved === undefined && before.approved === undefined ? {} : { approved }),
})

function asKnown<R extends SeenRow>(row: R, known: KnownRow): R {
  const { version, values, closed, key, can } = known
  const now = {
    ...{ version, values, closed, ...(can === undefined ? {} : { can }) },
    // What was there when the list was read may be gone by now.
    ...marksOf(known, row),
  }
  return { ...row, ...now, key: key ?? row.key }
}

export function seenOf(state: WriteState, unreadable: number): WritesSeen {
  const { queue, rows, halted, savedAt, saved, meanwhile, warnings, silent, steps } = state
  const { deleted } = state
  const closed = new Set(state.closed.keys())
  // Somebody else is signed in, or may be: what the first person typed is not theirs to read.
  const isOther = halted === 'person_changed' || halted === 'ended'
  const shown = isOther ? { ...state, queue: [], opened: [], steps: NO_STEPS, notice: null } : state
  const states = rowStates(shown)
  const count = (ones: readonly Pending[]): number =>
    ones.reduce((sum, one) => sum + typedCells(queue, one), 0)
  const ofPhase = (phase: Pending['phase']): readonly Pending[] =>
    queue.filter((one) => one.phase === phase)
  const onTheirWay = (did: WindowDid): number =>
    steps.all.filter((one) => one.isUnderWay === true && one.wanted === did).length
  const held = heldUp(queue)
  const heldTyped = count(queue.filter((one) => held.has(one.id)))
  const waiting = count(
    queue.filter((one, at) => isOnItsWay(one) && !held.has(one.id) && !isTypedAgain(queue, at)),
  )
  const touched = ofPhase('box').filter(({ isTouched }) => isTouched === true)
  const half = shown.queue.filter((one) => isStuck(shown.queue, one))
  const rowOf: WritesSeen['rowOf'] = (row, view) => {
    if (isOther) return row
    const known = knownIn(rows, row.id, view)
    const own = known === undefined || known.version < row.version ? row : asKnown(row, known)
    // Written in another view, where this one has no row to be told of it (known-rows.ts).
    const { id, version, key, closed: hidden, values, texts, doubts, approved } = own
    const now = { id, version, key, closed: hidden, values, view, texts, doubts, approved }
    const newest = asNewest(rows, now, state.views)
    if (newest === now) return own
    const told = { ...own, values: newest.values, ...marksOf(newest, own) }
    // With nobody else in between it is that version, and not only what was written: a window goes by it.
    const last = newestVersion(rows, id, state.views)
    const isOwn =
      last > version && ownSince(state.own, { record: id, from: version, to: last }) !== null
    return isOwn ? { ...told, version: last } : told
  }
  return {
    unsettled: new Set(
      shown.queue.flatMap(({ phase, record }) => (phase === 'box' ? [] : [record])),
    ),
    cellAt: (record, spot) => drawnAt(shown, states, held, record, spot),
    beneath: (record, spot) => beneathIn(shown.queue, record, spotKey(spot)),
    typedInto: (record, spot) => typedInto(shown.queue, record, spotKey(spot)),
    rowOf,
    known: (record, view) => {
      if (isOther) return null
      const row = knownIn(rows, record, view) ?? knownBeside(rows, record, view, state.views)
      if (row === undefined) return null
      const { id, version, key, closed: hidden, can, values, texts, doubts, approved } = row
      const marks = { texts, doubts, approved }
      return rowOf({ id, version, key, closed: hidden, can, values, ...marks }, view)
    },
    typeOf: (view) => state.views.get(view)?.type,
    problems: shown.queue.flatMap(
      (one) => problemOf(one, states.get(one.record), shown, held) ?? [],
    ),
    newRows: newRowsOf(shown),
    stuckRows: new Set([...states].flatMap(([record, { isTold }]) => (isTold ? [record] : []))),
    heldBy: new Map(
      shown.queue.filter(isDraft).flatMap((one) => {
        const spots = heldBy(shown.queue, one)
        return spots.length === 0 ? [] : [[one.record, spots] as const]
      }),
    ),
    halfRows: new Set(half.map(({ record }) => record)),
    ...{ waiting, heldUp: heldTyped },
    unsaved:
      waiting +
      heldTyped +
      count(ofPhase('listed')) +
      count(ofPhase('draft')) +
      touched.length +
      onTheirWay('change') +
      pressesIn(steps),
    isOffline: silent > 0,
    ...{ halted, savedAt, saved, warnings, closed, deleted, unreadable },
    ...(isOther ? { asked: new Map(), told: null } : { asked: state.asked, told: state.told }),
    askedAt: state.askedAt,
    waitsIn: (record) => waitsIn(isOther ? NOTHING_WAITS : state, record),
    hasWaiting:
      !isOther &&
      (state.waiting.size > 0 ||
        [...state.asked.values()].some(({ places }) =>
          [...places.values()].some((one) => one !== null),
        )),
    meanwhile: isOther ? new Map() : meanwhile,
    ...{ linking: isOther ? null : linkingSeen(state), unopened: state.unopened },
    outdated: state.outdated,
    undoIn: (view) => undoSeen(shown, view),
    isUndoing: (record, spot) => isReverting(shown.queue, record, spotKey(spot)),
    heldFrom: (record) => heldFrom(state, held, record),
    judgeable: (record) => (halted === null ? heldFrom(state, held, record) : 'unsaved'),
    isBroughtBack: (record) => isBroughtBack(steps, record),
    returning: onTheirWay('return'),
    mayChange: (record) => mayChange(shown.queue, record),
    isAwaited: (record, spot) => isAwaited(shown.queue, record, spotKey(spot)),
  }
}
