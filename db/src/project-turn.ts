// The turn of a write in its project (decision 0018 §2): a shared advisory lock, taken before the
// project row. Whoever changes the people, the roles or the packages takes it alone (0023), and it
// is handed out in the order it was asked for, so a change is never passed by a new write.
//
// A write does not wait for it with a connection in its hand. It asks once; when the answer is no,
// its transaction ends, the connection goes back to the pool, and the request waits in memory and
// begins again. Only asking has no place in the queue, so changes one after another could keep a
// write out for ever. One that was refused for a while therefore waits in the database, if there is
// a place: one for a project and QUEUE_PLACES in this process, because each costs a connection.
//
// The rows a write locks are waited for in the same way (decision 0019 §4, "Bağlantı tutmadan
// bekleme"): what runs after the turn throws RestartScope when a row is taken, and begins again from
// the first statement. So it may run more than once; nothing of an earlier run is left, because its
// transaction was rolled back.
import { setTimeout as sleep } from 'node:timers/promises'
import { sql, type RawBuilder, type Transaction } from 'kysely'
import type { Database } from './kysely.ts'

export interface ProjectWait {
  /** The whole wait for the turn; then ProjectBusyError. */
  readonly limitMs: number
  /** From here on the write waits in the database when there is a place. */
  readonly queueAfterMs: number
  /** Called after each refusal, when the connection is back in the pool. */
  readonly onBusy?: () => void
  /** The same after a write asked to begin again. A deadlock should never happen: it is for the log. */
  readonly onRestart?: (reason: RestartReason) => void
}

/** The limit is that of a statement (decision 0010 §10), as for whoever waits in the database. */
export const PROJECT_WAIT: ProjectWait = { limitMs: 5000, queueAfterMs: 500 }

/** Writes of this process that may wait for a turn in the database, all projects together. */
export const QUEUE_PLACES = 2

const FIRST_PAUSE_MS = 25
const LONGEST_PAUSE_MS = 200

/** The turn did not come in time. Nothing ran and nothing was written; the request may be repeated. */
export class ProjectBusyError extends Error {
  override readonly name = 'ProjectBusyError'
  constructor() {
    super('the turn of the project did not come in time')
  }
}

/**
 * Why a write begins again. Somebody else is in its way until they are done: 'locked' (a row it
 * writes or points to), 'same_request' (the same request is being answered), 'grown' (more records
 * belong to it than it had locked). Or somebody was faster: 'raced' (a unique index said so, and the
 * next run finds what they wrote), 'deadlock'.
 */
export type RestartReason = 'locked' | 'same_request' | 'grown' | 'raced' | 'deadlock'

/** Runs the write again, as long as the time and the tries last; then ProjectBusyError. */
export class RestartScope extends Error {
  override readonly name = 'RestartScope'
  readonly reason: RestartReason
  constructor(reason: RestartReason, options?: ErrorOptions) {
    super(`the write has to begin again: ${reason}`, options)
    this.reason = reason
  }
}

/** Runs in all: these do not get better by waiting, so more of them mean that something is wrong. */
const MOST_RUNS: Partial<Record<RestartReason, number>> = { raced: 3, deadlock: 3 }

/** How a write asks for the rows it locks. */
export interface RowLocks {
  /**
   * Null: ask once, and begin again when one is taken. Otherwise the write has a place to wait in the
   * database, for so many milliseconds.
   */
  readonly leftMs: () => number | null
  /** Told when every row is locked: the place is free for the next write. */
  readonly taken: () => void
}

const ASK_ONCE: RowLocks = { leftMs: () => null, taken: () => undefined }
const places = new WeakMap<object, RowLocks>()

/** Of the scope this transaction belongs to. */
export const rowLocksOf = (tx: Transaction<Database>): RowLocks => places.get(tx) ?? ASK_ONCE

/** Ends the transaction of a try that was refused; never leaves this module. */
class TurnRefused extends Error {
  override readonly name = 'TurnRefused'
}

/**
 * Writes the settings of the scope and takes the turn, shared, until the transaction ends. Throws
 * when the turn is refused.
 */
export type TakeTurn = (
  trx: Transaction<Database>,
  projectId: string,
  settings: RawBuilder<unknown>,
) => Promise<void>

const keyOf = (projectId: string): RawBuilder<unknown> =>
  sql`public.app_project_lock_key(${projectId}::uuid)`

const askOnce: TakeTurn = async (trx, projectId, settings) => {
  const { rows } = await sql<{ taken: boolean }>`
    select ${settings},
           pg_catalog.pg_try_advisory_xact_lock_shared(${keyOf(projectId)}) as taken`.execute(trx)
  if (rows[0]?.taken !== true) throw new TurnRefused()
}

/** lock_timeout, and the statement_timeout of the pool when that is shorter. */
const WAITED_TOO_LONG: readonly unknown[] = ['55P03', '57014']

const waitInQueue =
  (leftMs: () => number, taken: () => void): TakeTurn =>
  async (trx, projectId, settings) => {
    // Never 0: that would switch the limit off.
    const limit = String(Math.max(1, Math.round(leftMs())))
    await sql`select ${settings}, pg_catalog.set_config('lock_timeout', ${limit}, true)`.execute(
      trx,
    )
    try {
      await sql`select pg_catalog.pg_advisory_xact_lock_shared(${keyOf(projectId)})`.execute(trx)
    } catch (error) {
      if (WAITED_TOO_LONG.includes((error as { code?: unknown }).code)) throw new TurnRefused()
      throw error
    }
    // The place is kept until the rows are locked as well: who has waited for the turn would lose it
    // to a row that is written without a pause.
    places.set(trx, { leftMs: () => Math.max(1, leftMs()), taken })
    await sql`set local lock_timeout to default`.execute(trx)
  }

/** The projects a write of this process waits for in the database. */
const queued = new Set<string>()

/** Gives the place back; calling it again does nothing, the place may be somebody else's by then. */
type Leave = () => void

function takePlace(projectId: string): Leave | null {
  if (queued.size >= QUEUE_PLACES || queued.has(projectId)) return null
  queued.add(projectId)
  let here = true
  return () => {
    if (here) queued.delete(projectId)
    here = false
  }
}

/** Not all at the same moment: those who wait for one project were often refused together. */
const spread = (ms: number): number => ms * (0.8 + Math.random() * 0.4)

/** Whether the attempt that ended with this may be made again; what ran too often is busy. */
function mayRepeat(error: unknown, runs: Map<RestartReason, number>): boolean {
  if (error instanceof TurnRefused) return true
  if (!(error instanceof RestartScope)) return false
  const { reason } = error
  const run = (runs.get(reason) ?? 0) + 1
  runs.set(reason, run)
  if (run >= (MOST_RUNS[reason] ?? Infinity)) throw new ProjectBusyError()
  return true
}

/**
 * Runs `attempt`, which opens the transaction and takes the turn in it, until the turn is taken, and
 * returns what it returned. It is made again when the turn is refused, and when what ran after the
 * turn asked for that with RestartScope; any other error is the caller's.
 */
export async function inTurn<T>(
  projectId: string,
  { limitMs, queueAfterMs, onBusy, onRestart }: ProjectWait,
  attempt: (take: TakeTurn) => Promise<T>,
): Promise<T> {
  const start = performance.now()
  const waitedMs = (): number => performance.now() - start
  const leftMs = (): number => limitMs - waitedMs()
  const runs = new Map<RestartReason, number>()
  for (let pause = FIRST_PAUSE_MS; ; pause = Math.min(LONGEST_PAUSE_MS, pause * 2)) {
    // The place is there before the connection, and only until the turn and the rows are taken.
    const leave = waitedMs() >= queueAfterMs ? takePlace(projectId) : null
    try {
      return await attempt(leave === null ? askOnce : waitInQueue(leftMs, leave))
    } catch (error) {
      if (error instanceof RestartScope) onRestart?.(error.reason)
      if (!mayRepeat(error, runs)) throw error
    } finally {
      leave?.()
    }
    onBusy?.()
    const left = leftMs()
    if (left <= 0) throw new ProjectBusyError()
    await sleep(Math.min(left, spread(pause)))
  }
}
