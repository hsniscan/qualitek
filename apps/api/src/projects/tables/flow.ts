// What every change of a table or of a card and taking it back have in common (decision 0031, "Adım 3"; 0032, 7c), step
// by step, as in roles/flow.ts:
//   1. a request that was done before is answered as it was then, before anything else is asked;
//   2. without a lock the change is worked out: the validator takes a fifth of a second for a large
//      definition, and nobody waits for this transaction meanwhile;
//   3. without an agreement the effect is the answer and nothing is written;
//   4. the lock; then everything that could have changed is asked again, the repeated request first;
//   5. the version, the patch and the operation are written and the database puts them in force.
// Every answer but success is an error reply, so projectRoute rolls back whatever was written. No row of
// a record is locked. What the person called the column is written into the definition and into the patch,
// never into the log.
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import type { AccessPerson, TableRefused } from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { Caller } from '../../people/project-people-sql.ts'
import { isOk, replyOk, type ProjectErrorReply, type ProjectReply } from '../project-reply.ts'
import {
  changeWait,
  findChange,
  findWriter,
  lockDefinition,
  readPerson,
  writeChange,
  type StoredChange,
} from '../roles/change-sql.ts'
import {
  appliedData,
  effectData,
  failureReply,
  refusalReply,
  type Applied,
  type TableEffect,
  type TableFailure,
} from './outcomes.ts'
import {
  activateTable,
  fieldOf,
  isOf,
  tableOf,
  viewOf,
  type ChangePlace,
  type StoredTable,
} from './sql.ts'

/** The change, worked out before anybody waits for it. */
export interface Prepared {
  readonly ok: true
  /** The version it starts from. */
  readonly baseId: string
  readonly definition: JsonObject
  readonly patch: unknown
  readonly told: StoredTable
  /** Null when nobody asks for it: a change that is taken back, and one that is agreed to where it takes counting. */
  readonly effect: TableEffect | null
  /** Whether the person, with the roles they have under the lock, may do it; left out: whoever gets there may. */
  readonly check?: (person: AccessPerson) => TableRefused | null
  /** What the records say against it, asked under the lock: nobody writes one meanwhile. Left out: nothing. */
  readonly checkRecords?: () => Promise<ProjectErrorReply | null>
}

/** One request inside its scope. */
export interface TableRequest {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly tokenHash: Buffer
  readonly logger: Logger
  /** performance.now() when the request passed the limit; for the log. */
  readonly startedAt: number
  readonly id: string
  readonly confirmed: boolean
}

/** What tells the kinds of request apart; with the table or the card in the address. */
export type TableWork = ChangePlace & {
  readonly action: StoredTable['action']
  /** The change that is taken back; null for one that is made. */
  readonly revertsId: string | null
  /** Whether the stored patch is this very request; who sent it is asked beside it. */
  readonly isSame: (stored: StoredChange, told: StoredTable) => boolean
  /** The answer when the definition in force is not the one the change starts from. */
  readonly stale: TableFailure
  readonly prepare: () => Promise<Prepared | TableRefused | ProjectErrorReply>
}

export const callerOf = ({ tokenHash, scope }: TableRequest): Caller => ({
  tokenHash,
  projectId: scope.projectId,
})

/** The answer when the id was used before: 200 for the same request of the same person, else 409. */
async function answerBefore(
  { tx, scope, id }: TableRequest,
  work: TableWork,
): Promise<ProjectReply | null> {
  const stored = await findChange(tx, scope.projectId, id)
  if (stored === undefined) return null
  const told = tableOf(stored)
  const { resultId: versionId, at } = stored
  if (told === null || versionId === null) return failureReply('conflict')
  // one of several that were asked for at once is not the answer to a request for one (many-flow.ts)
  const isOne = !('batch' in told) || told.batch === undefined
  const isMine = isOne && stored.decidedBy === scope.userId && isOf(told, work)
  if (!isMine || !work.isSame(stored, told)) return failureReply('conflict')
  return replyOk(appliedData({ id, versionId, field: fieldOf(told), at }), 200)
}

/** Problems of one refusal in the log: code and place of each. */
const LOGGED_PROBLEMS = 20

export function refuse(
  { logger, scope, id }: TableRequest,
  refusal: TableRefused,
): ProjectErrorReply {
  if (refusal.code === 'column_rejected') {
    const { projectId } = scope
    const problems = refusal.problems.slice(0, LOGGED_PROBLEMS)
    logger.error('column rejected', { projectId, patchId: id, problems })
  }
  return refusalReply(refusal)
}

/** Everything that could have changed while the change was worked out, asked under the lock. */
async function checkLocked(
  request: TableRequest,
  work: TableWork,
  { baseId, check, checkRecords }: Prepared,
): Promise<ProjectReply | null> {
  const { tx, scope } = request
  const lock = await lockDefinition(tx, callerOf(request))
  if (!lock.ok) return failureReply(lock.outcome)
  // Two clicks: neither found the other's patch before the lock, and both get the same answer.
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (lock.status !== 'active') return failureReply('project_archived')
  // Whether somebody has filled a column that is taken back while this request waited, the database asks
  // when it puts the change in force: under this lock, when nobody writes a record.
  if (lock.definitionId !== baseId) return failureReply(work.stale)
  const refusal = check === undefined ? null : check(await readPerson(tx, scope, lock.level))
  if (refusal !== null) return refuse(request, refusal)
  return checkRecords === undefined ? null : checkRecords()
}

async function write(
  request: TableRequest,
  work: TableWork,
  { baseId, definition, patch, told }: Prepared,
): Promise<ProjectReply> {
  const { tx, scope, id, logger, startedAt } = request
  const { revertsId } = work
  const ids = { userId: scope.userId, projectId: scope.projectId, patchId: id }
  const change = { id, baseId, revertsId, definition, patch, impact: told, aboutTable: true }
  const written = await writeChange(tx, scope, change)
  // Not in this project (asked under the lock), so the id belongs to a patch elsewhere.
  if (written === null) return failureReply('conflict')
  const outcome = await activateTable(tx, callerOf(request), id)
  if (outcome !== 'activated') {
    if (outcome === 'invalid_patch')
      logger.error('table change broken', { ...ids, reason: outcome })
    return failureReply(outcome)
  }
  const [view, field] = [viewOf(told), fieldOf(told)]
  const applied: Applied = { id, field, ...written }
  return replyOk(appliedData(applied), 201, () => {
    const ms = Math.round(performance.now() - startedAt)
    logger.info('table change', { ...ids, action: work.action, view, card: work.card, field, ms })
  })
}

async function decide(request: TableRequest, work: TableWork): Promise<ProjectReply> {
  const { tx, scope } = request
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (scope.projectStatus !== 'active') return failureReply('project_archived')
  // Taking one back is always possible.
  const wait = work.revertsId === null ? await changeWait(tx, scope.projectId, true) : null
  if (wait !== null) return failureReply('table_change_limit_reached', { retryAfterSeconds: wait })
  const prepared = await work.prepare()
  if (!isOk(prepared)) return 'status' in prepared ? prepared : refuse(request, prepared)
  if (!request.confirmed && prepared.effect !== null) {
    // The first change of the definition ends that the installation can be taken back, for good.
    const writer = await findWriter(tx, scope.projectId, prepared.baseId)
    return replyOk(effectData(prepared.effect, writer?.baseId === null))
  }
  return (await checkLocked(request, work, prepared)) ?? (await write(request, work, prepared))
}

/** Runs one request; a refusal is logged by id, action and code, never with what was asked for. */
export async function changeTable(request: TableRequest, work: TableWork): Promise<ProjectReply> {
  const reply = await decide(request, work)
  if (!isOk(reply)) {
    const { userId, projectId } = request.scope
    const { action, view, card } = work
    const { code } = reply
    request.logger.warn('table change refused', {
      ...{ userId, projectId, patchId: request.id },
      ...{ action, view, card, code },
    })
  }
  return reply
}
