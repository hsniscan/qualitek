// What changing the roles and taking a change back have in common (decision 0014 §13), step by step:
//   1. a request that was done before is answered as it was then, before anything else is asked;
//   2. without a lock the change is worked out (about a quarter of a second for a large definition:
//      nobody waits for this transaction meanwhile);
//   3. without an agreement the effect is the answer and nothing is written;
//   4. the lock; then everything that could have changed is asked again, the repeated request first;
//   5. the version, the patch and the operation are written and the database puts them in force.
// Every answer but success is an error reply, so projectRoute rolls back whatever was written: the
// function undoes only its own work, and a patch row that stayed would say that a change happened.
import { checkRoleRights, undoOf, type RolePlan } from '@qualitek/engine'
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import type { Logger } from '../../logger.ts'
import type { Caller } from '../../people/project-people-sql.ts'
import { isOk, replyOk, type ProjectErrorReply, type ProjectReply } from '../project-reply.ts'
import {
  activateChange,
  changeWait,
  findChange,
  lockDefinition,
  readPerson,
  writeChange,
  type StoredChange,
  type StoredImpact,
  type WrittenChange,
} from './change-sql.ts'
import { NOBODY, readHolders, readNames, readRemoval, type Holders } from './holders.ts'
import type { RoleFailure } from './outcomes.ts'
import { personOf } from './person.ts'
import { effectData, failureReply, refusalReply, UNCHANGED } from './replies.ts'
import { seenOf } from './seen.ts'

/** The change, worked out and allowed, before anybody was asked about the people. */
export interface Prepared {
  readonly ok: true
  readonly plan: RolePlan
  /** The definition it starts from. */
  readonly definition: JsonObject
  readonly baseId: string
  /** The id made for a role that is new; undefined when the change makes none. */
  readonly newRole: string | undefined
  readonly moveTo: string | null
}

/** One request inside its scope. */
export interface RoleRequest {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly tokenHash: Buffer
  readonly logger: Logger
  /** performance.now() when the request passed the limit; for the log. */
  readonly startedAt: number
  readonly id: string
  readonly confirmed: string | null
}

/** What tells the two kinds of request apart. */
export interface RoleWork {
  /** For the log and the stored impact: the kind of the intent, or `revert`. */
  readonly action: string
  /** The change that is taken back; null for an ordinary one. */
  readonly revertsId: string | null
  /** Kept in the impact: what a repeated request is compared with. */
  readonly intent: Pick<StoredImpact, 'change'>
  /** Whether the stored patch is this very request; who sent it is asked beside it. */
  readonly isSame: (stored: StoredChange) => boolean
  /** The answer when the definition in force is not the one the change starts from. */
  readonly stale: RoleFailure
  /** Works the change out; the limits of the project are asked before. */
  readonly prepare: () => Promise<Prepared | ProjectErrorReply>
}

const callerOf = ({ tokenHash, scope }: RoleRequest): Caller => ({
  tokenHash,
  projectId: scope.projectId,
})

interface Applied extends Omit<StoredImpact, 'change'> {
  readonly id: string
  readonly versionId: string
  readonly at: Date
}

const appliedData = ({ id, action, role, versionId, at, ...numbers }: Applied): object => ({
  result: 'applied',
  change: {
    id,
    action,
    role,
    versionId,
    at: at.toISOString(),
    moved: numbers.moved,
    cleared: numbers.cleared,
    revoked: numbers.revoked,
  },
})

/** The answer when the id was used before: 200 for the same request of the same person, else 409. */
async function answerBefore(
  { tx, scope, id }: RoleRequest,
  work: RoleWork,
): Promise<ProjectReply | null> {
  const stored = await findChange(tx, scope.projectId, id)
  if (stored === undefined) return null
  const { impact, resultId, at } = stored
  if (stored.decidedBy !== scope.userId || impact === null || resultId === null) {
    return failureReply('conflict')
  }
  if (!work.isSame(stored)) return failureReply('conflict')
  return replyOk(appliedData({ ...impact, id, versionId: resultId, at }), 200)
}

/**
 * Whether the project takes another change today; taking one back is always possible. Not asked again
 * under the lock: the definition is still the one of before, so no change was made in between.
 */
async function limitReply(
  { tx, scope }: RoleRequest,
  { revertsId }: RoleWork,
): Promise<ProjectErrorReply | null> {
  const wait = revertsId === null ? await changeWait(tx, scope.projectId) : null
  return wait === null
    ? null
    : failureReply('role_change_limit_reached', { retryAfterSeconds: wait })
}

type FoundHolders = { readonly ok: true; readonly holders: Holders } | ProjectErrorReply

/** Whom the change reaches: by what happens to the role, whichever request brought it about. */
async function holdersOf(
  request: RoleRequest,
  { plan, moveTo }: Prepared,
  stale: RoleFailure,
): Promise<FoundHolders> {
  const { tx, scope } = request
  const { role, change } = plan.effect
  if (role === null || change === 'added') return { ok: true, holders: NOBODY }
  if (change === 'changed') {
    return { ok: true, holders: await readHolders(tx, scope.projectId, role) }
  }
  const found = await readRemoval(tx, callerOf(request), role, moveTo)
  if (found.ok) return found
  // Gone from the definition in force since the change was worked out.
  return failureReply(found.outcome === 'role_unknown' ? stale : found.outcome)
}

/** The word for what this request shows, or would show now. */
const seenIn = (
  { revertsId, intent }: RoleWork,
  { plan, baseId }: Prepared,
  holders: Holders,
): string => seenOf(holders, plan.effect.dropped, { baseId, revertsId, intent })

async function answerEffect(
  request: RoleRequest,
  work: RoleWork,
  prepared: Prepared,
): Promise<ProjectReply> {
  const found = await holdersOf(request, prepared, work.stale)
  if (!isOk(found)) return found
  const { holders } = found
  const { definition, newRole, plan } = prepared
  const names = await readNames(request.tx, callerOf(request), holders.problem?.members ?? [])
  const seen = seenIn(work, prepared, holders)
  const ownerOnlyUndo =
    work.revertsId === null &&
    checkRoleRights(undoOf(plan.comparison), personOf(request.scope)) !== null
  const { effect } = plan
  return replyOk(effectData({ definition, effect, newRole, holders, seen, names, ownerOnlyUndo }))
}

/** A broken agreement with the database, or a fault of this server: 500, with ids in the log. */
function broken({ logger, scope, id }: RoleRequest, reason: RoleFailure | 'numbers_differ'): void {
  const { userId, projectId } = scope
  logger.error('role change broken', { userId, projectId, patchId: id, reason })
}

/** Everything that could have changed while the change was worked out, asked under the lock. */
async function checkLocked(
  request: RoleRequest,
  work: RoleWork,
  prepared: Prepared,
): Promise<FoundHolders | ProjectReply> {
  const { tx, scope } = request
  const lock = await lockDefinition(tx, callerOf(request))
  if (!lock.ok) return failureReply(lock.outcome)
  // Two clicks: neither found the other's patch before the lock, and both get the same answer.
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (lock.status !== 'active') return failureReply('project_archived')
  if (lock.definitionId !== prepared.baseId) return failureReply(work.stale)
  const person = await readPerson(tx, scope, lock.level)
  const refusal = checkRoleRights(prepared.plan.comparison, person)
  if (refusal !== null) return refusalReply(refusal, prepared.definition, prepared.newRole)
  const found = await holdersOf(request, prepared, work.stale)
  if (!isOk(found)) return found
  const { holders } = found
  if (seenIn(work, prepared, holders) !== request.confirmed) {
    return failureReply('state_changed')
  }
  if (holders.problem === null) return found
  const people = await readNames(tx, callerOf(request), holders.problem.members)
  return failureReply(holders.problem.code, { details: { people } })
}

const done = (
  { logger, scope, startedAt }: RoleRequest,
  { id, action, role, moved, cleared, revoked }: Applied,
): void => {
  logger.info('role change', {
    userId: scope.userId,
    projectId: scope.projectId,
    patchId: id,
    action,
    role,
    moved,
    cleared,
    revoked,
    ms: Math.round(performance.now() - startedAt),
  })
}

async function write(
  request: RoleRequest,
  work: RoleWork,
  { plan, baseId, moveTo }: Prepared,
  { moved, cleared, revoked, members, invitations }: Holders,
): Promise<ProjectReply> {
  const { tx, scope, id } = request
  const numbers = { moved, cleared, revoked }
  const role = plan.role ?? ''
  const isGone = plan.effect.change === 'removed'
  const written: WrittenChange | null = await writeChange(tx, scope, {
    id,
    baseId,
    revertsId: work.revertsId,
    definition: plan.definition,
    patch: plan.patch,
    impact: {
      action: work.action,
      ...work.intent,
      role,
      effect: plan.effect,
      ...numbers,
      // The rows the change writes to, by id: their operations have no other tie to it.
      members: isGone ? members.map((member) => member.id) : [],
      invitations: isGone ? invitations : [],
    } satisfies StoredImpact & Readonly<Record<string, unknown>>,
  })
  // Not in this project (asked under the lock), so the id belongs to a patch elsewhere.
  if (written === null) return failureReply('conflict')
  const set = await activateChange(tx, callerOf(request), id, moveTo)
  if (!set.ok) {
    const reply = failureReply(set.outcome)
    if (reply.status === 500) broken(request, set.outcome)
    return reply
  }
  const same = (['moved', 'cleared', 'revoked'] as const).every(
    (n) => set.numbers[n] === numbers[n],
  )
  if (!same) {
    broken(request, 'numbers_differ')
    return { ok: false, status: 500, code: 'internal_error' }
  }
  const applied: Applied = { id, action: work.action, role, ...numbers, ...written }
  return replyOk(appliedData(applied), 201, () => {
    done(request, applied)
  })
}

async function decide(request: RoleRequest, work: RoleWork): Promise<ProjectReply> {
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (request.scope.projectStatus !== 'active') return failureReply('project_archived')
  const limited = await limitReply(request, work)
  if (limited !== null) return limited
  const prepared = await work.prepare()
  if (!isOk(prepared)) return prepared
  if (prepared.plan.patch.ops.length === 0) return replyOk(UNCHANGED)
  if (request.confirmed === null) return answerEffect(request, work, prepared)
  const checked = await checkLocked(request, work, prepared)
  if (!isOk(checked) || !('holders' in checked)) return checked
  return write(request, work, prepared, checked.holders)
}

/** Runs one request; a refusal is logged by id, action and code, never with what was asked for. */
export async function changeRoles(request: RoleRequest, work: RoleWork): Promise<ProjectReply> {
  const reply = await decide(request, work)
  if (!isOk(reply)) {
    const { userId, projectId } = request.scope
    const reason = reply.details?.['reason']
    request.logger.warn('role change refused', {
      userId,
      projectId,
      patchId: request.id,
      action: work.action,
      code: reply.code,
      ...(typeof reason === 'string' ? { reason } : {}),
    })
  }
  return reply
}
