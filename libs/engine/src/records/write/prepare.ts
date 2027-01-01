/**
 * The first part of a write (decision 0019 §4, "Yazıcının üç parçası"): locks, reads and checks, and writes nothing but
 * the first row of a counter. A record that may not be written is left out and says why; the others go on.
 */
import type { ScopedDb } from '@qualitek/db/query'
import type { Clock } from '../model/clock.ts'
import { errorAt } from '../model/errors.ts'
import type { FieldError } from '../model/errors.ts'
import { textsLeaving } from '../model/text-plan.ts'
import { openProposals } from '../proposals/open.ts'
import type { OpenProposals } from '../proposals/open.ts'
import type { AskedOfRecord, TakenBack } from '../proposals/propose.ts'
import type { WhyLeft } from '../proposals/split.ts'
import { partsLeft } from '../read/text-left.ts'
import { NO_ASSIGNMENTS } from './assign-records.ts'
import type { AssignmentPlan } from './assign-records.ts'
import { withFills } from './fill-records.ts'
import type { Misfit } from './fill-turns.ts'
import { keyHolders } from './keys.ts'
import type { Counters } from './locks.ts'
import { factsFor, inSight, keysNow, lockAll, readHanging, readNamed } from './look.ts'
import type { Named } from './look.ts'
import { modelFor, openAction, openChange, openNew } from './open-rows.ts'
import type { OpenRow } from './open-rows.ts'
import { RowRefused } from './refused.ts'
import { withKeys } from './rekey.ts'
import type { Keyed, KeysAsked, Rekeyed } from './rekey.ts'
import { IdTakenError, restarting } from './restart.ts'
import { readLinkers } from './rules.ts'
import { settledRow } from './settle-rows.ts'
import type { Known } from './settle-rows.ts'
import { changesNothing } from './settled-row.ts'
import type {
  AcceptedRow,
  ErasedRow,
  NewRecord,
  RequestRow,
  RevivedRow,
  UpdatedRow,
} from './settled-row.ts'
import type { Standing } from './standing.ts'
import type { RecordWriter } from './writer.ts'

/** A record from the bin, with the key it has when it is back. */
export interface RevivedRecord extends RevivedRow {
  readonly key: string
}

/** What is written, by what is done with each record. */
export interface Prepared {
  readonly created: readonly NewRecord[]
  readonly updated: readonly UpdatedRow[]
  readonly deleted: readonly ErasedRow[]
  readonly restored: readonly RevivedRecord[]
  readonly rekeyed: readonly Rekeyed[]
  readonly parked: readonly string[]
  /** What the counters say when these are written. */
  readonly counters: Counters
  readonly assignments: AssignmentPlan
}

export interface KeptText {
  readonly id: string
  readonly path: string
}

/** What waits for a yes, of a record that is not refused; `version`: as it stands before the write. */
export interface PreparedAsk extends AskedOfRecord {
  readonly version: number
}
export interface PreparedLeft {
  readonly id: string
  readonly path: string
  readonly why: WhyLeft
}

/** Records that can be written now, in the transaction that locked what they need. Made here only. */
export class PreparedRows {
  readonly #rows: Prepared
  readonly refused: readonly RowRefused[]
  /** Changes that change nothing: they are neither written nor refused. */
  readonly unchanged: readonly UpdatedRow[]
  /** The records that are written, in the order of the request. */
  readonly ids: readonly string[]
  /** Texts of an import that were not written, because something stands in their place (decision 0034 §4a). */
  readonly kept: readonly KeptText[]
  /** Of a request that knows of it (`proposes`): values to ask for, and those that are only told (decision 0034 §7). */
  readonly asks: readonly PreparedAsk[]
  readonly back: readonly TakenBack[]
  readonly left: readonly PreparedLeft[]
  /** For the log and never for the answer: what a rule would have written and the fields do not take. */
  readonly misfits: readonly Misfit[]

  constructor(
    rows: Prepared,
    more: Pick<PreparedRows, 'refused' | 'unchanged' | 'ids'> &
      Partial<Pick<PreparedRows, 'misfits' | 'kept' | 'asks' | 'back' | 'left'>>,
  ) {
    this.#rows = rows
    this.misfits = more.misfits ?? []
    this.kept = more.kept ?? []
    this.asks = more.asks ?? []
    this.back = more.back ?? []
    this.left = more.left ?? []
    this.refused = more.refused
    this.unchanged = more.unchanged
    this.ids = more.ids
  }

  get rows(): Prepared {
    return this.#rows
  }
}

const isRefused = (row: object): row is RowRefused => row instanceof RowRefused

interface Sorted<T> {
  readonly good: readonly T[]
  readonly refused: readonly RowRefused[]
}

function sorted<T extends object>(all: readonly (T | RowRefused)[]): Sorted<T> {
  return {
    good: all.filter((row): row is T => !isRefused(row)),
    refused: all.filter(isRefused),
  }
}

/** With a record that is refused nothing of it is asked for either. */
function takenOut(
  opened: readonly OpenRow[],
  accepted: readonly AcceptedRow[],
): Pick<PreparedRows, 'asks' | 'back' | 'left'> {
  const isIn = new Set(accepted.map(({ id }) => id))
  const own = opened.filter(({ id }) => isIn.has(id))
  return {
    asks: own.flatMap((row) =>
      row.op === 'update'
        ? (row.asks ?? []).map((one) => ({
            ...{ recordId: row.id, version: row.now.version },
            ...one,
          }))
        : [],
    ),
    back: own.flatMap((row) =>
      row.op === 'update' ? (row.back ?? []).map((path) => ({ recordId: row.id, path })) : [],
    ),
    left: own.flatMap((row) =>
      row.op === 'update' || row.op === 'create'
        ? (row.left ?? []).map((one) => ({ id: row.id, ...one }))
        : [],
    ),
  }
}

function result(
  rows: readonly RequestRow[],
  { rows: accepted, refused, restored, ...keyed }: Keyed,
  before: readonly RowRefused[],
  misfits: readonly Misfit[],
  opened: readonly OpenRow[],
): PreparedRows {
  const updated = accepted.filter((row) => row.op === 'update')
  const unchanged = updated.filter(changesNothing)
  const still = new Set(unchanged.map(({ id }) => id))
  const { created, rekeyed, parked, counters } = keyed
  const { asks, back, left } = takenOut(opened, accepted)
  const asked = new Set(asks.map(({ recordId }) => recordId))
  const kept = [...created, ...updated].flatMap(({ id, write }) =>
    write.keptFrom.map((path) => ({ id, path })),
  )
  return new PreparedRows(
    {
      ...{ created, rekeyed, parked, counters, assignments: NO_ASSIGNMENTS },
      updated: updated.filter(({ id }) => !still.has(id)),
      deleted: accepted.filter((row) => row.op === 'delete'),
      restored: withKeyBack(accepted, restored),
    },
    {
      refused: [...before, ...refused].sort(inOrderOf(rows)),
      ...{ misfits, kept, asks, back, left },
      unchanged: unchanged.filter(({ id }) => !asked.has(id)),
      ...{ ids: accepted.map(({ id }) => id).filter((id) => !still.has(id)) },
    },
  )
}

/** What an operation is undone with (records/undo), checked there and in the same transaction. */
export function preparedToUndo(
  { rows: accepted, restored, ...keyed }: Keyed,
  assignments: AssignmentPlan,
): PreparedRows {
  const { created, rekeyed, parked, counters } = keyed
  const given = [...assignments.ended, ...assignments.given].map(({ recordId }) => recordId)
  return new PreparedRows(
    {
      ...{ created, rekeyed, parked, counters, assignments },
      updated: accepted.filter((row) => row.op === 'update'),
      deleted: accepted.filter((row) => row.op === 'delete'),
      restored: withKeyBack(accepted, restored),
    },
    {
      ...{ refused: [], unchanged: [] },
      ids: [...new Set([...accepted.map(({ id }) => id), ...given])],
    },
  )
}

/** What the rules write into records that stand (apply-fills.ts), worked out in the same transaction, under the locks. */
export const preparedToFill = (updated: readonly UpdatedRow[]): PreparedRows =>
  new PreparedRows(
    {
      ...{ created: [], updated, deleted: [], restored: [], rekeyed: [], parked: [] },
      ...{ counters: new Map(), assignments: NO_ASSIGNMENTS },
    },
    { refused: [], unchanged: [], ids: updated.map(({ id }) => id) },
  )

const withKeyBack = (
  rows: readonly AcceptedRow[],
  keys: ReadonlyMap<string, string>,
): readonly RevivedRecord[] =>
  rows
    .filter((row) => row.op === 'restore')
    .map((row) => ({ ...row, key: keys.get(row.id) ?? row.now.key }))

const inOrderOf = (rows: readonly RequestRow[]): ((a: Id, b: Id) => number) => {
  const order = new Map(rows.map(({ id }, i) => [id, i]))
  return (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
}
interface Id {
  readonly id: string
}

/** The new records of the request, which need nothing of the database to be looked at. */
function openFresh(writer: RecordWriter, named: readonly Named[], clock: Clock): Sorted<OpenRow> {
  return sorted<OpenRow>(
    named.flatMap(({ row, model }) =>
      row.op === undefined || row.op === 'create' ? [openNew(writer, model, row, clock)] : [],
    ),
  )
}

/** The others, each beside the record as it stands. */
function openThere(
  writer: RecordWriter,
  named: readonly Named[],
  {
    standing,
    clock,
    waiting,
  }: {
    readonly standing: ReadonlyMap<string, Standing>
    readonly clock: Clock
    readonly waiting: OpenProposals
  },
): Sorted<OpenRow> {
  return sorted<OpenRow>(
    named.flatMap(({ row, model }): (OpenRow | RowRefused)[] => {
      const now = standing.get(row.id)
      if (row.op === 'update')
        return [openChange(writer, model, row, { now, clock, waiting: waiting.get(row.id) })]
      return row.op === 'delete' || row.op === 'restore'
        ? [openAction(writer, model, row, now)]
        : []
    }),
  )
}

/**
 * Record -> the texts of its lists that name more than the request links, and that nobody said may go (decision 0034
 * §4a): every way to write a link comes through here, and none of them loses a number in silence.
 */
async function textsLeft(
  tx: ScopedDb,
  writer: RecordWriter,
  opened: readonly OpenRow[],
): Promise<ReadonlyMap<string, readonly FieldError[]>> {
  const leaving = opened.flatMap((row) =>
    row.op === 'update'
      ? textsLeaving(row.model, row.now.data, row.open.links).map((one) => ({ ...one, id: row.id }))
      : [],
  )
  if (leaving.length === 0) return new Map()
  const left = await partsLeft(tx, writer, leaving)
  const errors = leaving.flatMap(({ id, field: { path } }, n) => {
    const parts = left[n] ?? []
    return parts.length === 0
      ? []
      : [{ id, error: { ...errorAt({ path }, 'text_left'), left: parts } }]
  })
  return new Map(
    [...Map.groupBy(errors, ({ id }) => id)].map(([id, all]) => [
      id,
      all.map(({ error }) => error),
    ]),
  )
}

function settleAll(
  writer: RecordWriter,
  opened: readonly OpenRow[],
  known: Known,
  {
    tooMany,
    left,
  }: {
    readonly tooMany: ReadonlySet<string>
    readonly left: ReadonlyMap<string, readonly FieldError[]>
  },
): Sorted<AcceptedRow> {
  return sorted<AcceptedRow>(
    opened.map((row) => {
      const answered = settledRow(writer, row, known)
      if (isRefused(answered)) return answered
      if (tooMany.has(row.id)) return new RowRefused(row.id, { code: 'too_many_dependents' })
      const fields = left.get(row.id)
      return fields === undefined
        ? answered
        : new RowRefused(row.id, { code: 'validation_failed', fields })
    }),
  )
}

const idsWith = (rows: readonly Pick<RequestRow, 'op' | 'id'>[], op: RequestRow['op']): string[] =>
  rows.filter((row) => (row.op ?? 'create') === op).map(({ id }) => id)

/** `clock`: in the time zone of the project. The records may be of several types and point to one another. */
export async function prepareRows(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly RequestRow[],
  clock: Clock,
): Promise<PreparedRows> {
  if (new Set(rows.map(({ id }) => id)).size < rows.length) throw new IdTakenError()
  const newIds = idsWith(rows, 'create')
  const allowed = sorted<Named>(
    rows.map((row) => {
      const model = modelFor(writer, row)
      return isRefused(model) ? model : { row, model }
    }),
  )
  const fresh = openFresh(writer, allowed.good, clock)
  return restarting(async () => {
    const seen = await inSight(tx, writer, allowed.good)
    const { held, counters } = await lockAll(tx, writer, seen, fresh.good)
    const { standing, ended } = await readNamed(tx, writer, seen, held)
    const asking = rows.filter((row) => row.op === 'update' && row.proposes === true)
    const waiting = await openProposals(tx, writer, idsWith(asking, 'update'))
    const there = openThere(writer, allowed.good, { standing, clock, waiting })
    const opened = [...fresh.good, ...there.good].sort(inOrderOf(rows))
    const { moves, chain, beside, tooMany } = await readHanging(tx, writer, opened, held)
    const facts = await factsFor(tx, writer, opened, { chain, ended, newIds })
    // of another project the database says it, when the record is written
    if (newIds.some((id) => facts.records.has(id))) throw new IdTakenError()
    const erased = idsWith(opened, 'delete')
    const known: Known = {
      ...{ facts, ended, clock, deleted: new Set(erased) },
      beside: new Map(opened.flatMap((r) => (r.op === 'create' ? [[r.id, r.model.id]] : []))),
    }
    const left = await textsLeft(tx, writer, opened)
    const settled = settleAll(writer, opened, known, { tooMany, left })
    const early = [allowed, fresh, there, settled].flatMap(({ refused }) => refused)
    const news = new Set(newIds)
    const asked: KeysAsked = {
      ...{ writer, chain, counters, renamed: new Set(moves.renamed.map(({ id }) => id)) },
      around: { facts, beside, linkers: await readLinkers(tx, writer, erased) },
      keyNow: keysNow(standing, chain, ended),
      lost: new Set(early.map(({ id }) => id).filter((id) => news.has(id))),
      holdersOf: (keys) => keyHolders(tx, writer, keys),
    }
    const { keyed, misfits } = await withFills(tx, writer, await withKeys(settled.good, asked))
    return result(rows, keyed, early, misfits, opened)
  })
}
