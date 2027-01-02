import type { ApiResult } from '../../api/contract.ts'
import type { Withdrawn } from '../../api/proposals-schema.ts'
import type { WroteRecord } from '../../api/records-client.ts'
import { pathOf } from '../marks/marks.ts'
import { spotKey } from './cell-spot.ts'
import { fateOf } from './fate.ts'
import type { Pending, PendingCell, Queue } from './pending.ts'
import { bare, savedStep, type Press, type Step, type Steps } from './steps.ts'
import { fallen, workedThrough } from './undo-press.ts'
import { again, heard, MOST_FAULTS, type Answered, type WriteState } from './write-state.ts'

// A value that was typed and waits for the yes of the main company (decision 0034 §7): it is not written, and what stood
// there stands there still. Plain data and functions; what waits in the rows of a page is asked for by the page
// (modules/waiting-marks.ts) and told to `waitsRead`.

/** What waits at a place of a record, whoever asked for it. */
export interface Waits {
  readonly id: string
  /** As `pathOf` has it, which is how a column is called. */
  readonly path: string
  readonly value: unknown
  /** This person asked for it, and takes it back. */
  readonly isOwn: boolean
  /** This person may say yes or no to it. */
  readonly canDecide: boolean
}

/** What waits at a place by something done here. */
export interface AskedNow {
  readonly id: string
  /** As `plainOf` of a cell has it. */
  readonly value: unknown
  /** False: a colleague asked for the same before. */
  readonly isOwn: boolean
}
/** Of one record, by `pathOf`; null: nothing of this side waits there any more. */
export interface AskedIn {
  /** When the last answer came, counted with the questions of the lists: a page that was asked for since knows better. */
  readonly turn: number
  readonly places: ReadonlyMap<string, AskedNow | null>
}

/**
 * What is told of it, until something else is typed. `asked_beside`: the place was empty, and it waits with others that
 * are decided together with it. `waits`: a colleague has asked for that already.
 */
export type AskedCode =
  'asked' | 'asked_beside' | 'waits' | 'withdrawn' | 'decided' | 'withdraw_gone' | 'withdraw_failed'
export interface AskedNotice {
  readonly id: string
  readonly view: string
  readonly code: AskedCode
}

const NO_WAITS: ReadonlyMap<string, readonly Waits[]> = new Map()

/** What waits in the record, by the path of its column: as the page has read it, and what was done here since. */
export function waitsIn(
  { waiting, asked }: Pick<WriteState, 'waiting' | 'asked'>,
  record: string,
): ReadonlyMap<string, readonly Waits[]> {
  const [listed, done] = [waiting.get(record) ?? [], asked.get(record)?.places]
  if (listed.length === 0 && done === undefined) return NO_WAITS
  const all = new Map<string, readonly Waits[]>()
  for (const [path, now] of done ?? [])
    if (now !== null) all.set(path, [{ ...now, path, canDecide: false }])
  for (const one of listed) {
    const now = done?.get(one.path)
    // Of their own only the last word waits.
    if (now !== undefined && (one.isOwn || one.id === now?.id)) continue
    all.set(one.path, [...(all.get(one.path) ?? []), one])
  }
  return all
}

/** The page has read what waits in these records; `turn`: when it was asked for. */
export function waitsRead(
  state: WriteState,
  records: readonly string[],
  found: readonly (Waits & { readonly record: string })[],
  turn: number,
): WriteState {
  if (turn < state.forgottenAt) return state
  const waiting = new Map(state.waiting)
  for (const record of records) waiting.delete(record)
  for (const { record, ...one } of found) waiting.set(record, [...(waiting.get(record) ?? []), one])
  // What was done here before that is in it.
  const isOlder = (record: string, last: number): boolean => records.includes(record) && last < turn
  const asked = new Map(
    [...state.asked].filter(([record, { turn: last }]) => !isOlder(record, last)),
  )
  return { ...state, waiting, asked }
}

type Wrote = Pick<WroteRecord, 'operationId' | 'proposed' | 'withdrawn'>

/** The cells of the write that were asked for, and are not written. */
export const askedCells = (one: Pending, { proposed = [] }: Wrote): readonly PendingCell[] =>
  one.cells.filter(({ spot }) => proposed.some(({ path }) => path === pathOf(spot)))

const withPlaces = (
  state: WriteState,
  record: string,
  turn: number,
  places: readonly (readonly [string, AskedNow | null])[],
): WriteState['asked'] =>
  new Map([
    ...state.asked,
    [record, { turn, places: new Map([...(state.asked.get(record)?.places ?? []), ...places]) }],
  ])

/** What was typed there after it is the last word, also when it is what stands there: it takes back what waits. */
export const overAsked = (queue: Queue, one: Pending, cells: readonly PendingCell[]): Queue => {
  const keys = new Set(cells.map(({ spot }) => spotKey(spot)))
  return cells.length === 0
    ? queue
    : queue.map((other) =>
        other !== one &&
        other.record === one.record &&
        other.cells.some(({ spot }) => keys.has(spotKey(spot)))
          ? { ...other, isOverAsked: true }
          : other,
      )
}

/** The step of a write of which some or all was asked for: to be undone it is taken back. */
export function askedStep(steps: Steps, one: Pending, wrote: Wrote): Steps {
  const { operationId, proposed = [] } = wrote
  const cells = askedCells(one, wrote)
  const ids = proposed.filter(({ isNew }) => isNew).map(({ id }) => id)
  const written = { ...one, cells: one.cells.filter((cell) => !cells.includes(cell)) }
  if (ids.length === 0) return savedStep(steps, written, operationId)
  const again = { ...one, request: null, phase: 'waiting', tries: 0, faults: 0 } as const
  const kept: Pending = { ...again, cells }
  // With an operation the step stays; without one it is only this.
  const saved = operationId === null ? steps : savedStep(steps, written, operationId)
  return {
    ...saved,
    all: saved.all.map((step) =>
      step.id === one.id
        ? {
            ...step,
            asked: { ids, write: kept, ...(operationId === null ? {} : { whole: again }) },
          }
        : step,
    ),
  }
}

const isOwnIn = (waits: ReturnType<typeof waitsIn>, path: string, id: string): boolean =>
  waits.get(path)?.some((one) => one.isOwn && one.id === id) === true

/** What the answer to a write says of what waits. */
export function askedBy(state: WriteState, one: Pending, wrote: Wrote, end: number): WriteState {
  const { proposed = [] } = wrote
  const cells = askedCells(one, wrote)
  // An answer that was lost says it no more when it comes again: what waited under these is gone all the same.
  const over = one.isOverAsked === true ? one.cells.filter((cell) => !cells.includes(cell)) : []
  const withdrawn = [
    ...(wrote.withdrawn ?? []),
    ...over.map(({ spot }) => ({ path: pathOf(spot) })),
  ]
  if (proposed.length + withdrawn.length === 0) return state
  const before = waitsIn(state, one.record)
  const places = [
    ...withdrawn.map(({ path }) => [path, null] as const),
    ...proposed.map(({ id, path, isNew }) => {
      const value = cells.find(({ spot }) => pathOf(spot) === path)?.value ?? null
      return [path, { id, value, isOwn: isNew || isOwnIn(before, path, id) }] as const
    }),
  ]
  const isBeside = cells.every(({ bases }) => bases.every((base) => base === ''))
  const code: AskedCode =
    proposed.length === 0
      ? 'withdrawn'
      : proposed.some(({ isNew }) => isNew)
        ? isBeside
          ? 'asked_beside'
          : 'asked'
        : 'waits'
  return {
    ...state,
    ...{ asked: withPlaces(state, one.record, end, places), askedAt: end },
    // That it was done again would say that it is written.
    notice: null,
    told: { id: `${one.id} ${String(end)}`, view: one.view, code },
  }
}

const withoutPlaces = (
  state: WriteState,
  record: string,
  ids: readonly string[],
  end: number,
  paths: readonly string[] = [],
): WriteState['asked'] => {
  const own = [...waitsIn(state, record)].flatMap(([path, all]) =>
    all.some(({ id }) => ids.includes(id)) ? [path] : [],
  )
  return withPlaces(
    state,
    record,
    end,
    [...new Set([...own, ...paths])].map((path) => [path, null] as const),
  )
}

/** The press on "Undo" that took back what the step had asked for has its answer. */
export function withdrawAnswered(
  state: WriteState,
  line: Pending,
  { press, step }: { readonly press: Press; readonly step: Step },
  result: ApiResult<Withdrawn>,
  { now, end }: Answered,
): WriteState {
  const { asked } = step
  if (asked === undefined) return workedThrough(state, press, () => [])
  const told = (code: AskedCode): AskedNotice => ({ id: press.id, view: press.view, code })
  if (!result.ok) {
    const fate = fateOf(result)
    if (fate.is === 'halt') return { ...state, halted: fate.code }
    if (fate.is === 'busy') {
      const notBefore = now + Math.max(1, fate.seconds ?? 1) * 1000
      const queue = state.queue.map((one) => (one.id === line.id ? { ...one, notBefore } : one))
      return { ...heard(state), queue }
    }
    if (fate.is === 'again' && (fate.why === 'offline' || line.faults + 1 < MOST_FAULTS))
      return again(state, line, fate.why === 'fault', now)
    // Asked again it does the same: the step stays for the next press.
    const next = heard(fallen(state, press, { code: 'undo_unknown', isKept: true }))
    return { ...next, notice: null, told: told('withdraw_failed') }
  }
  const { withdrawn, skipped } = result.data
  if (withdrawn.length === 0) {
    const code = skipped.some((one) => one.code === 'decided') ? 'decided' : 'withdraw_gone'
    const next = heard(fallen(state, press, { code: 'no_longer' }))
    return { ...next, notice: null, told: told(code) }
  }
  const places = withoutPlaces(state, step.record, withdrawn, end)
  const next = { ...heard(state), asked: places, askedAt: end, told: told('withdrawn') }
  // The rest of it was written: that is undone by the same press.
  if (step.operation !== null) {
    const rest: Step = {
      ...bare(step),
      ...(step.name === undefined ? {} : { name: step.name }),
      ...(asked.whole === undefined ? {} : { whole: asked.whole }),
    }
    return {
      ...next,
      queue: next.queue.filter((one) => one !== line && one.id !== line.id),
      steps: {
        ...next.steps,
        all: next.steps.all.map((one) => (one.id === step.id ? rest : one)),
      },
    }
  }
  return workedThrough(next, press, (last) => [
    {
      ...{ ...bare(last), isUndone: true, place: press.at, left: asked.write },
      ...(last.name === undefined ? {} : { name: last.name }),
    },
  ])
}

/** The button beside the cell took it back, or could not. */
export function takenBack(
  state: WriteState,
  asked: {
    readonly id: string
    readonly view: string
    readonly record: string
    readonly path: string
  },
  result: ApiResult<Withdrawn>,
  end: number,
): WriteState {
  const { id, view, record, path } = asked
  const told = (code: AskedCode): AskedNotice => ({ id: `${id} ${String(end)}`, view, code })
  if (!result.ok) return { ...state, told: told('withdraw_failed') }
  const { withdrawn, skipped } = result.data
  if (!withdrawn.includes(id))
    return {
      ...state,
      told: told(skipped.some(({ code }) => code === 'decided') ? 'decided' : 'withdraw_gone'),
    }
  return {
    ...state,
    ...{ asked: withoutPlaces(state, record, [id], end, [path]), askedAt: end },
    told: told('withdrawn'),
    // There is nothing left of it to be undone.
    steps: {
      ...state.steps,
      all: state.steps.all.filter(
        (one) => one.operation !== null || one.asked?.ids.includes(id) !== true,
      ),
    },
  }
}
