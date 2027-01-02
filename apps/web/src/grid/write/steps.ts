import { plainOf, spotKey, type CellSpot } from './cell-spot.ts'
import { isBegun, isCarriedOnly, isDraft } from './drafts.ts'
import { knownIn, type KnownRows } from './known-rows.ts'
import type { Label } from '../types.ts'
import { has, withoutBox, withoutNames, type Pending, type Queue } from './pending.ts'
import { isOnPage, pageOf } from './view-id.ts'

// What a person has done in the tables of a project since the page was opened, for it to be undone and done again
// (decision 0029, sections 1 and 2): one step for each write. Its order is that of the typing and not of the answers,
// which may come the other way round. Plain data and functions; what a press makes of a step is in undoing.ts.

export type Way = 'undo' | 'redo'

export interface StepCell {
  readonly spot: CellSpot
  /** What was written there, only to be compared (`plainOf`). */
  readonly value: string
  /** What may have stood there before. */
  readonly bases: readonly string[]
  /** What its column was called: it is told by that where there is no such column (cell-writes.ts). */
  readonly heading?: Label
}

/** A record of another type than those of the table: it is in none of its rows. */
export interface OtherType {
  readonly type: string
  /** What one of them is called. */
  readonly label: Label
}

/** That a doubtful value is right (approval.ts), as it was done first. */
export interface Judged {
  readonly path: string
  readonly rule: string
  /** False: it was taken back. */
  readonly isApproved: boolean
  /** What its column is called; not there once the rights have changed. */
  readonly heading?: Label
}

export type WholeKind = 'opening' | 'deletion' | 'return'
/**
 * What is done with a record that is there, and not by typing; `change`: several of its cells at once, in a window;
 * `approval`: one of its values was said to be right, or not any more (`judged`).
 */
export type WindowDid = 'deletion' | 'return' | 'change' | 'approval'

/**
 * Of the rules that were put to the records that stand. `applied`: they were, and it can be undone. `unsure`: no answer
 * came, and the strip over the table can still find it out; `lost`: it cannot any more. `undo_unsure`: the same of its
 * undoing.
 */
export type RulesAre = 'applying' | 'applied' | 'unsure' | 'lost' | 'undoing' | 'undo_unsure'

/** Done by a window over the table on many records at once; undone elsewhere. */
export type ManyKind = 'bound' | 'accepted'

export interface Step {
  /** That of its write in the queue; of a record that was opened in a window its own. */
  readonly id: string
  /**
   * `opening`, `deletion` and `return` are of the record itself; the last is out of the bin. `unsure`: from a window that
   * was closed before anybody knew what came of it (`wanted`). `rules`: of many records at once, by the strip over the
   * table (rules-step.ts). `bound`: a text was linked on many records at once (`boundStep`).
   * `accepted`: so are values somebody has said yes to. `withdrawal`: the button beside a cell has taken back what
   * waited there; a press says so, and the next one goes on to what is older.
   */
  readonly kind: 'cell' | WholeKind | 'unsure' | 'rules' | ManyKind | 'withdrawal'
  /** Its row, its columns and its type are found there; what was done last is looked for on its page (view-id.ts). */
  readonly view: string
  readonly record: string
  /** When it was typed, undone or done again last, counted. Another number: it is not the same step any more. */
  readonly place: number
  readonly isUndone: boolean
  /** The operation that is undone next, whichever way it goes. Null: it was never written. */
  readonly operation: string | null
  /** Once it is written. */
  readonly cells: readonly StepCell[]
  /** It was taken out of the queue before it was written: with it the write comes back. */
  readonly left?: Pending
  /** Was asked to be undone, and nobody knows what came of it: it is asked again with the same id. */
  readonly request?: string
  /** What the record is called, for a table that does not know it. */
  readonly name?: string
  /**
   * Of the record itself: whether this person may delete it. Whoever may not takes their own opening back, and does not
   * bring the record again. Not there: nobody has said.
   */
  readonly canDelete?: boolean
  /** Of the record itself: it was undone before, so its operation is not the one it was first done with. */
  readonly isAgain?: true
  /** Of an unsure one: what was tried; left out: to open a record. */
  readonly wanted?: WindowDid
  /** Of an unsure return: the record was seen where it was, and only by which operation nobody knows. */
  readonly isBack?: true
  /**
   * Of an unsure one: nobody waits for its answer in the window any more, and it will still be told. Until then no press
   * goes past it, nor is it for this one: it is only said that it is on its way (`onItsWay`).
   */
  readonly isUnderWay?: true
  readonly of?: OtherType
  /** No value was written by it: it has no cells. */
  readonly judged?: Judged
  /** What it asked for waits for a yes, and was not written (asked.ts); `write`: with that it is asked for again. */
  readonly asked?: {
    readonly ids: readonly string[]
    readonly write: Pending
    /** With what was written by the same request; not there: nothing was. */
    readonly whole?: Pending
  }
  /** What it asked for was taken back; once the rest is undone too, both are sent together again. */
  readonly whole?: Pending
  /** Of `rules`. `since`: when its undoing was asked for, counted with the places; until its end is known. */
  readonly rules?: { readonly is: RulesAre; readonly since?: number }
}

/** Somebody has pressed: bound to its step at once, whatever is typed until its turn comes. */
export interface Press {
  readonly id: string
  readonly way: Way
  /** That of the step, and not where somebody has pressed: only its page is the same. */
  readonly view: string
  readonly record: string
  readonly spots: readonly CellSpot[]
  /** What the columns of `spots` are called, in their order. */
  readonly headings?: readonly (Label | undefined)[]
  readonly step: string
  /** That of the step when it was pressed. */
  readonly place: number
  /** When it was pressed, counted with the places. */
  readonly at: number
  /** The server was asked once more what became of the write. */
  readonly isAsked?: true
  /**
   * It would delete a record: `open` while the person is asked, `yes` once they have said so. Without either nothing is
   * ever deleted.
   */
  readonly question?: 'open' | 'yes'
}

export const isOfRecord = ({ kind }: Pick<Step, 'kind'>): boolean =>
  kind === 'opening' || kind === 'deletion' || kind === 'return'
/** Whether the record goes into the bin by it: nothing does that before the person was asked. */
export const deletes = (kind: Step['kind'], way: Way): boolean =>
  kind === 'deletion' ? way === 'redo' : isOfRecord({ kind }) && way === 'undo'

/**
 * Whether the operation the step goes by has left its record in the bin. To undo that operation does the opposite: only
 * as long as this is so does `deletes` say what the server will do.
 */
const isInBin = ({ kind, isUndone }: Step): boolean => deletes(kind, isUndone ? 'undo' : 'redo')

export const isMovedNow = ({ all }: Steps, record: string): boolean =>
  all.some((one) => one.record === record && one.isUnderWay === true)
/** What this person has done with the record last has brought it back, as far as it is known. */
export function isBroughtBack({ all }: Steps, record: string): boolean {
  const last = all
    .filter((one) => one.record === record && one.kind !== 'cell' && one.isUnderWay !== true)
    // A change says nothing of whether it is there.
    .filter(({ wanted }) => wanted !== 'change' && wanted !== 'approval')
    .toSorted((a, b) => a.place - b.place)
    .at(-1)
  if (last === undefined) return false
  if (!isOfRecord(last)) return last.isBack === true
  return !isInBin(last) && (last.kind !== 'opening' || last.isAgain === true)
}

export const unnamed = ({ path, rule, isApproved }: Judged): Judged => ({
  ...{ path, rule, isApproved },
})

/** With nothing that may not be there. */
export const bare = (step: Step): Step => {
  const { id, kind, view, record, place, isUndone, operation, cells } = step
  const { of, wanted, isAgain, isBack, isUnderWay, rules, judged } = step
  const own = {
    ...{ id, kind, view, record, place, isUndone, operation, cells },
    ...(wanted === undefined ? {} : { wanted }),
    ...(isAgain === undefined ? {} : { isAgain }),
    ...(isBack === undefined ? {} : { isBack }),
    ...(isUnderWay === undefined ? {} : { isUnderWay }),
    ...(rules === undefined ? {} : { rules }),
    ...(judged === undefined ? {} : { judged: unnamed(judged) }),
  }
  return of === undefined ? own : { ...own, of }
}

export interface Steps {
  readonly all: readonly Step[]
  /** In their order; the first is being worked off. */
  readonly presses: readonly Press[]
  /** By page: when something was typed there last. What was undone before that is not done again. */
  readonly typedAt: ReadonlyMap<string, number>
  readonly count: number
}
export const NO_STEPS: Steps = { all: [], presses: [], typedAt: new Map(), count: 0 }

/** Of all tables together; the oldest is forgotten. */
export const MOST_STEPS = 1000

export const typedIn = ({ typedAt }: Steps, view: string): number => typedAt.get(pageOf(view)) ?? 0
const isBound = ({ presses }: Steps, { id }: Step): boolean =>
  presses.some(({ step }) => step === id)

/** The opening of a record is older than whatever was done in it, whenever that was typed. */
function placeOf(all: readonly Step[], step: Step): number {
  if (step.kind !== 'cell') return step.place
  const opening = all.find(({ kind, record }) => kind === 'opening' && record === step.record)
  return Math.max(step.place, opening?.place ?? 0)
}

/** Without this step, which cannot be done again; what lies under it would come in the wrong order. */
export const withoutRedo = (all: readonly Step[], one: Step): readonly Step[] =>
  all.filter((other) => other.id !== one.id && (!isOnPage(other.view, one.view) || !other.isUndone))

/** As if every press that waits had been worked off. */
export const asIfDone = (steps: Steps): readonly Step[] =>
  steps.presses.reduce<readonly Step[]>((all, { step, way, at }) => {
    const one = all.find(({ id }) => id === step)
    if (one === undefined) return all
    // What they delete by it they do not bring back.
    if (way === 'undo' && deletes(one.kind, way) && one.canDelete === false)
      return withoutRedo(all, one)
    // That takes long, and nobody goes past it before its end is known. What is lost is only told.
    const next: Step =
      one.kind === 'rules' && one.rules?.is !== 'lost'
        ? { ...one, rules: { is: 'undoing', since: at } }
        : { ...one, isUndone: way === 'undo', place: at }
    return all.map((other) => (other === one ? next : other))
  }, steps.all)

/** When it was undone, or that was asked for; null: it is not. */
const undoneAt = ({ isUndone, place, rules }: Step): number | null =>
  isUndone ? place : (rules?.since ?? null)

/** What is undone next on the page, or done again; `all`: as `asIfDone` has them. */
export function nextStep(
  steps: Steps,
  view: string,
  way: Way,
  all: readonly Step[] = asIfDone(steps),
): Step | undefined {
  const since = typedIn(steps, view)
  const own = all.filter((one) => isOnPage(one.view, view))
  // In the order they were undone: the record first, and then what was in it.
  if (way === 'redo')
    return own
      .filter((one) => (undoneAt(one) ?? 0) > since)
      .toSorted((a, b) => (undoneAt(a) ?? 0) - (undoneAt(b) ?? 0))
      .at(-1)
  const here = own.filter(({ isUndone }) => !isUndone)
  const rank = ({ kind }: Step): number => (kind === 'cell' ? 1 : 0)
  // Of the same place the one that came later into the list; an opening before its cells.
  return here.toSorted((a, b) => placeOf(all, a) - placeOf(all, b) || rank(a) - rank(b)).at(-1)
}

/** The step a press comes up to and does not go past, since what was asked for there has no answer yet. */
export function onItsWay(steps: Steps, view: string, way: Way): Step | undefined {
  // There is nothing to be done again after it: whoever presses means what they have done last.
  const one = nextStep(steps, view, way) ?? nextStep(steps, view, 'undo')
  return one?.isUnderWay === true ? one : undefined
}

/** Something was typed on the page: what was undone there before is not done again. */
export const withTyping = (steps: Steps, view: string): Steps => ({
  ...steps,
  count: steps.count + 1,
  typedAt: new Map([...steps.typedAt, [pageOf(view), steps.count + 1]]),
})

const asTyped = (steps: Steps, one: Pending, view: string, place = steps.count): Steps => {
  const before = steps.all.find(({ id }) => id === one.id)
  const kind = one.kind === 'create' ? 'opening' : 'cell'
  const { record } = one
  const step: Step = {
    ...(before ?? { id: one.id, kind, record, isUndone: false, operation: null, cells: [] }),
    ...{ view, place },
    ...(one.number === undefined ? {} : { name: one.number }),
  }
  return { ...steps, all: [...steps.all.filter((other) => other !== before), step] }
}

const isSame = (one: Queue, other: Queue): boolean => {
  const [a, b] = [withoutBox(one), withoutBox(other)]
  return a.length === b.length && a.every((pending, at) => pending === b[at])
}

/** Something was typed into the cell; the same steps when that has changed nothing in the queue. */
export function typedAt(
  steps: Steps,
  before: Queue,
  queue: Queue,
  {
    record,
    view,
    spot,
  }: { readonly record: string; readonly view: string; readonly spot: CellSpot },
): Steps {
  if (isSame(before, queue)) return steps
  const isNew = (one: Pending | undefined): one is Pending =>
    one !== undefined && !before.includes(one)
  const key = spotKey(spot)
  // A half text of the same cell in another table was only left there: nobody has typed it now.
  const own = queue.findLast(
    (one) =>
      one.kind === 'update' &&
      one.phase !== 'box' &&
      one.trouble?.code !== 'left_open' &&
      has(one, record, key),
  )
  // Once it was sent, what is typed is no part of it any more.
  const opening = queue.find(
    (one) => one.kind === 'create' && one.record === record && one.request === null,
  )
  const now = withTyping(steps, view)
  // What is still looked up beside a new row is a part of it as soon as it is known.
  const isInRow = opening !== undefined && (isNew(opening) || isNew(own))
  const all = [...(isInRow ? [opening] : []), ...(isNew(own) ? [own] : [])]
  return all.reduce((next, one) => asTyped(next, one, view), now)
}

/**
 * Cells that came apart from a new row (gone-cells.ts) were typed with it: each is undone by itself, before the row is.
 * Of a row that is none of these steps, as after the page was loaded again, there is nothing to undo.
 */
export function apartSteps(steps: Steps, row: Pending, apart: readonly Pending[]): Steps {
  const opening = steps.all.find(({ id }) => id === row.id)
  if (opening === undefined) return steps
  return apart.reduce((all, one) => asTyped(all, one, one.view, opening.place), steps)
}

/** The same of a whole write, as when it is tried again or a record is opened. */
export function typedAgain(steps: Steps, before: Queue, queue: Queue, id: string): Steps {
  const one = queue.find((other) => other.id === id)
  if (one === undefined || before.includes(one)) return steps
  // Typed over in another table it is a step of that one, whichever it was typed in first.
  const { view } = steps.all.find((step) => step.id === id) ?? one
  return asTyped(withTyping(steps, view), one, view)
}

export interface AddedRecord extends Pick<Step, 'id' | 'view' | 'record' | 'operation'> {
  readonly name?: string | undefined
  readonly canDelete?: boolean | undefined
  readonly of?: OtherType | undefined
}
/**
 * Something was done with a whole record elsewhere than in the queue; without an operation nobody knows whether it was.
 * With the id of a step that is there it is that one, of which more is known now: it stays where it stands.
 */
export const movedStep = (
  steps: Steps,
  {
    id,
    view,
    record,
    operation,
    name,
    canDelete,
    of,
    did,
    isBack = false,
    isUnderWay = false,
  }: AddedRecord & {
    readonly did: WholeKind
    readonly isBack?: boolean
    readonly isUnderWay?: boolean
  },
): Steps => {
  const before = steps.all.find((one) => one.id === id)
  const next = before === undefined ? withTyping(steps, view) : steps
  const place = before?.place ?? next.count
  const added: Step = {
    ...{ id, view, record, operation, place, isUndone: false, cells: [] },
    kind: operation === null ? 'unsure' : did,
    ...(operation === null && did !== 'opening' ? { wanted: did } : {}),
    ...(isBack ? { isBack } : {}),
    ...(isUnderWay ? { isUnderWay } : {}),
    ...(name === undefined ? {} : { name }),
    ...(canDelete === undefined ? {} : { canDelete }),
    ...(of === undefined ? {} : { of }),
  }
  if (before !== undefined)
    return { ...next, all: next.all.map((one) => (one === before ? added : one)) }
  return { ...next, all: [...next.all, added] }
}
/**
 * The cells of a record were changed in a window, all of them by one operation; without one nobody knows whether they
 * were. As in `movedStep` it is the step with this id, where there is one already.
 */
export function changedStep(
  steps: Steps,
  {
    isUnderWay = false,
    isAsked = false,
    cells,
    ...asked
  }: AddedRecord & {
    readonly cells: readonly StepCell[]
    readonly isUnderWay?: boolean
    /** Nothing was written, and some of it waits for a yes (asked.ts). */
    readonly isAsked?: boolean
    readonly judged?: Judged
  },
): Steps {
  const { id, view, record, operation, name, judged } = asked
  const wanted = judged === undefined ? 'change' : 'approval'
  const before = steps.all.find((one) => one.id === id)
  const next = before === undefined ? withTyping(steps, view) : steps
  const step: Step = {
    ...{ id, view, record, operation, cells, isUndone: false, place: before?.place ?? next.count },
    ...(operation === null && !isAsked ? { kind: 'unsure', wanted } : { kind: 'cell' }),
    ...(isUnderWay ? { isUnderWay } : {}),
    ...(judged === undefined ? {} : { judged }),
    ...(name === undefined ? {} : { name }),
  }
  return {
    ...next,
    all:
      before === undefined
        ? [...next.all, step]
        : next.all.map((one) => (one === before ? step : one)),
  }
}
/** It was not done after all: there is nothing to undo. */
export const withoutStep = (steps: Steps, id: string | undefined): Steps =>
  steps.all.some((one) => one.id === id)
    ? { ...steps, all: steps.all.filter((one) => one.id !== id) }
    : steps
/**
 * A text that an upload left behind is linked on many records (decision 0034 §4a), or values that waited are accepted
 * (§7). No press undoes that, nor goes past it to what is older: it is only said where it is undone. It goes once it is
 * undone, or with the table.
 */
export function boundStep(
  steps: Steps,
  { id, view }: Pick<Step, 'id' | 'view'>,
  kind: ManyKind | 'withdrawal' = 'bound',
): Steps {
  const next = withTyping(withoutStep(steps, id), view)
  const step: Step = {
    ...{ id, view, kind, record: '', place: next.count },
    ...{ isUndone: false, operation: null, cells: [] },
  }
  return { ...next, all: [...next.all, step] }
}
export const addedStep = (steps: Steps, record: AddedRecord): Steps =>
  movedStep(steps, { ...record, did: 'opening' })

/**
 * These are looked up again for a record that was opened just now: it is as if they were typed after it, so that they
 * are undone before it, all of one row with it. Not what nobody has typed.
 */
export function placedAgain(steps: Steps, queue: Queue, ids: readonly string[]): Steps {
  const going = queue.filter(({ id }) => ids.includes(id))
  const again = [...new Set(going.map(({ record }) => record))].flatMap((record) => {
    const own = queue.filter((one) => one.record === record)
    const row = own.find(isDraft)
    if (row !== undefined) return isBegun(queue, row) ? [row] : []
    const sought = own.filter((one) => going.includes(one))
    const fields = sought.flatMap(({ cells }) => cells.map(({ spot }) => spot.field))
    // What waits for one of them in the same row is written after it.
    const held = own.filter(
      (one) =>
        one.phase === 'lookup' &&
        !going.includes(one) &&
        one.cells.some(({ spot }) => spot.within?.some((field) => fields.includes(field))),
    )
    return [...sought, ...held]
  })
  return again.reduce((all, one) => asTyped(withTyping(all, one.view), one, one.view), steps)
}

/**
 * A name that is looked for once more since what it stands on is another one: it goes back before that does, or it
 * would not fit what comes back.
 */
export function placedBehind(steps: Steps, queue: Queue, ids: readonly string[]): Steps {
  return ids.reduce<Steps>((now, id) => {
    const one = queue.find((other) => other.id === id)
    const own = now.all.find((step) => step.id === id)
    const { within = [] } = one?.cells[0]?.spot ?? {}
    const places = now.all.flatMap(({ record, cells, place }) =>
      record === own?.record &&
      cells.some(({ spot }) => spot.item === undefined && within.includes(spot.field))
        ? [place]
        : [],
    )
    if (own === undefined || own.kind !== 'cell' || places.length === 0) return now
    const placed: Step = { ...own, place: Math.max(own.place, ...places) }
    return { ...now, all: [...now.all.filter((step) => step !== own), placed] }
  }, steps)
}

/** The row was typed into then last. */
const lastTypedIn = ({ all }: Steps, record: string): number =>
  Math.max(0, ...all.filter((step) => step.record === record).map(({ place }) => place))

/**
 * A name of a new row is looked for once more: until it is known it stands beside the row, as when it was typed. Not
 * what nobody has typed. An answer may have asked for it: what was typed elsewhere meanwhile is newer, and is undone
 * before it.
 */
export const soughtSteps = (steps: Steps, sought: readonly Pending[]): Steps =>
  sought
    .filter((one) => !isCarriedOnly(one))
    .reduce((all, one) => asTyped(all, one, one.view, lastTypedIn(all, one.record)), steps)

/**
 * Something that was done with a whole record went back, or came again, by `operation`. The server undoes only what was
 * done with a record last: what stands next in line of the same record goes by that operation from now on, which left the
 * record as it does. Not where it did not: somebody else, or a window that nobody knows the end of, was between the two.
 * Then the step keeps its own, which the server does not undo any more; with the other a record would be deleted by a
 * press of which nobody is asked. An opening that nobody has undone yet keeps its own as well: with that the server also
 * sees whether somebody else has written into the record since.
 */
export function inTurn(all: readonly Step[], moved: Step, operation: string): readonly Step[] {
  const next = all
    .filter((one) => one.id !== moved.id && one.record === moved.record && isOfRecord(one))
    .filter((one) => one.isUndone !== moved.isUndone && one.operation !== null)
    .toSorted((a, b) => a.place - b.place)
    .at(-1)
  if (next === undefined || (next.kind === 'opening' && next.isAgain !== true)) return all
  if (isInBin(next) !== isInBin(moved)) return all
  return all.map((one) => (one === next ? { ...one, operation } : one))
}

/** What the rows say of the records that were opened, deleted or brought back; the same steps when that is no news. */
export function withRights(steps: Steps, rows: KnownRows): Steps {
  const told = ({ kind, record, view, canDelete }: Step): boolean | undefined =>
    isOfRecord({ kind }) ? (knownIn(rows, record, view)?.can?.delete ?? canDelete) : canDelete
  if (steps.all.every((step) => told(step) === step.canDelete)) return steps
  const now = (step: Step): Step => {
    const canDelete = told(step)
    return canDelete === undefined ? step : { ...step, canDelete }
  }
  return { ...steps, all: steps.all.map(now) }
}

/** It is written: from now on there is something to undo. Null: nothing was changed by it. */
export const savedStep = (steps: Steps, one: Pending, operation: string | null): Steps => ({
  ...steps,
  all: steps.all.flatMap((step) => {
    if (step.id !== one.id) return [step]
    if (operation === null) return []
    const cells =
      step.kind === 'cell'
        ? one.cells.map(({ spot, value, bases, heading }) => ({
            ...{ spot, value: plainOf(value), bases },
            ...(heading === undefined ? {} : { heading }),
          }))
        : []
    return [{ ...step, operation, cells }]
  }),
})

/**
 * What was taken out of the queue goes on from what an answer has made true, like whatever still waits there: `behind`
 * is given a queue of the write that was answered and of one that was typed after it.
 */
export const withLefts = (steps: Steps, one: Pending, behind: (queue: Queue) => Queue): Steps =>
  steps.all.some(({ left }) => left?.record === one.record)
    ? {
        ...steps,
        all: steps.all.map((step) => {
          const { left } = step
          if (left?.record !== one.record) return step
          return { ...step, left: behind([one, left]).find(({ id }) => id === left.id) ?? left }
        }),
      }
    : steps

/** Without an operation they wait for nothing in the queue. */
const OF_NO_WRITE: ReadonlySet<Step['kind']> = new Set([
  ...(['unsure', 'rules', 'bound', 'accepted', 'withdrawal'] as const),
])

/** Nothing is left of it in the queue, and nothing was written. */
function isOver(queue: Queue, { id, kind, operation, left, asked }: Step): boolean {
  // The strip says what becomes of the rules, and the window what becomes of a text.
  if (operation !== null || left !== undefined || asked !== undefined || OF_NO_WRITE.has(kind))
    return false
  const one = queue.find((other) => other.id === id)
  if (one === undefined) return true
  // The person has emptied the row again: it is as if they had never been in it.
  return isDraft(one) && one.request === null && !isBegun(withoutBox(queue), one)
}

/** After every change of the queue: without what has gone from it, and without what nobody can come back to. */
export function settledSteps(steps: Steps, queue: Queue): Steps {
  const over = new Set(steps.all.filter((one) => isOver(queue, one)))
  const isPast = (one: Step): boolean =>
    one.isUndone && one.place <= typedIn(steps, one.view) && !isBound(steps, one)
  if (over.size === 0 && steps.all.length <= MOST_STEPS && !steps.all.some(isPast)) return steps
  const all = steps.all
    .filter((one) => !over.has(one) && !isPast(one))
    .map((one) => {
      if (one.kind !== 'opening' || one.operation !== null) return one
      // What was typed into the row beside it is in it now; not once the row was sent: then it was left.
      const isSent = queue.some(({ id, request }) => id === one.id && request !== null)
      const joined = [...over].filter(({ record }) => !isSent && record === one.record)
      return { ...one, place: Math.max(one.place, ...joined.map(({ place }) => place)) }
    })
  const oldest = new Set(
    all.toSorted((a, b) => a.place - b.place).slice(0, Math.max(0, all.length - MOST_STEPS)),
  )
  return { ...steps, all: all.filter((one) => !oldest.has(one) || isBound(steps, one)) }
}

/** The rights changed: what linked records, people and parties are called is not kept (as `withoutNames`). */
export const forgottenSteps = (steps: Steps): Steps => ({
  ...steps,
  all: steps.all.map((step) => ({
    ...bare(step),
    ...(step.request === undefined ? {} : { request: step.request }),
    ...(step.left === undefined ? {} : { left: withoutNames(step.left) }),
    ...(step.asked === undefined
      ? {}
      : { asked: { ids: step.asked.ids, write: withoutNames(step.asked.write) } }),
  })),
})

/** All that waits is left for good: what was written can still be undone. */
export const writtenSteps = (steps: Steps): Steps => ({
  ...steps,
  presses: [],
  all: steps.all.filter(
    ({ operation, kind, asked }) =>
      operation !== null || asked !== undefined || OF_NO_WRITE.has(kind),
  ),
})
