// Several changes of one table in one transaction (decision 0036 §4, §6), in the order of flow.ts and with its functions:
// every column is a version, a patch and an operation of its own, put in force one after the other, and all of them are
// there or none. The patches carry the id of the request (`batch`), by which a repeated one finds them and by which they
// count as one change of the day. The first patch has the id of the request itself, so one id is used once.
import { createHash } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import type { AccessPerson, TableRefused } from '@qualitek/engine'
import { isOk, replyOk, type ProjectErrorReply, type ProjectReply } from '../project-reply.ts'
import {
  changeWait,
  findBatch,
  findChange,
  findWriter,
  lockDefinition,
  readPerson,
  writeChange,
  type StoredChange,
} from '../roles/change-sql.ts'
import { callerOf, refuse, type TableRequest } from './flow.ts'
import { failureReply } from './outcomes.ts'
import { activateTable, fieldOf, tableOf, type Batch, type StoredTable } from './sql.ts'

export interface ManyStep {
  readonly definition: JsonObject
  readonly patch: unknown
  /** What it says of itself, but for the batch. */
  readonly told: StoredTable
}
export interface ManyPrepared {
  readonly ok: true
  readonly baseId: string
  readonly steps: readonly ManyStep[]
  /** What the first of them keeps of the whole request. */
  readonly batch: Omit<Batch, 'id'>
  /** Null: nobody asks for it. `endsInstallUndo` is added here. */
  readonly effect: object | null
  readonly check?: (person: AccessPerson) => TableRefused | null
}
export interface ManyWork {
  readonly view: string
  readonly action: 'add_columns' | 'archive_columns'
  readonly isSame: (batch: Batch, changes: readonly StoredTable[]) => boolean
  readonly prepare: () => Promise<ManyPrepared | TableRefused | ProjectErrorReply>
  /** Asked under the lock, where nobody writes a record: what was prepared, or what is left of it. */
  readonly settle?: (
    prepared: ManyPrepared,
  ) => Promise<ManyPrepared | TableRefused | ProjectErrorReply>
}

/** Of the change at this place; the same for the same request. */
export function patchId(requestId: string, at: number): string {
  if (at === 0) return requestId
  const hex = createHash('sha256')
    .update(`${requestId} ${String(at)}`)
    .digest('hex')
  // as a random one is written (RFC 9562, version 8: made by the program)
  const parts = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
  ]
  return [...parts, hex.slice(20, 32)].join('-')
}

interface Done {
  readonly versionId: string
  readonly told: StoredTable
  readonly at: Date
}
/** `versionId`: the one in force after the last of them; null: nothing was changed. */
const doneData = (done: readonly Done[], { kept = [] }: Omit<Batch, 'id'>): object => ({
  result: 'applied',
  versionId: done.at(-1)?.versionId ?? null,
  columns: done.map(({ told }) => ({
    field: fieldOf(told),
    isRestored: told.action === 'restore_column',
  })),
  kept,
})

async function answerBefore(
  { tx, scope, id }: TableRequest,
  { view, isSame }: ManyWork,
): Promise<ProjectReply | null> {
  const first = await findChange(tx, scope.projectId, id)
  if (first === undefined) return null
  const batch = batchOf(first)
  if (batch === null || first.decidedBy !== scope.userId) return failureReply('conflict')
  const done = (await findBatch(tx, scope.projectId, id)).flatMap((stored): readonly Done[] => {
    const told = tableOf(stored)
    const { resultId, at } = stored
    return told === null || resultId === null ? [] : [{ versionId: resultId, told, at }]
  })
  const changes = done.map(({ told }) => told)
  const isOfTable = changes.every((told) => told.action !== 'arrange_card' && told.view === view)
  if (!isOfTable || !isSame(batch, changes)) return failureReply('conflict')
  return replyOk(doneData(done, batch), 200)
}
function batchOf(stored: StoredChange): Batch | null {
  const told = tableOf(stored)
  return told !== null && 'batch' in told ? (told.batch ?? null) : null
}

async function checkLocked(
  request: TableRequest,
  work: ManyWork,
  { baseId, check }: ManyPrepared,
): Promise<ProjectReply | null> {
  const { tx, scope } = request
  const lock = await lockDefinition(tx, callerOf(request))
  if (!lock.ok) return failureReply(lock.outcome)
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (lock.status !== 'active') return failureReply('project_archived')
  if (lock.definitionId !== baseId) return failureReply('definition_changed')
  const refusal = check === undefined ? null : check(await readPerson(tx, scope, lock.level))
  return refusal === null ? null : refuse(request, refusal)
}

async function write(
  request: TableRequest,
  { view, action }: ManyWork,
  { baseId, steps, batch }: ManyPrepared,
): Promise<ProjectReply> {
  const { tx, scope, id, logger, startedAt } = request
  const ids = { userId: scope.userId, projectId: scope.projectId, patchId: id }
  const done: Done[] = []
  let last = baseId
  for (const [i, { definition, patch, told }] of steps.entries()) {
    const own = patchId(id, i)
    const impact = { ...told, batch: i === 0 ? { id, ...batch } : { id, of: batch.of } }
    const change = { id: own, baseId: last, revertsId: null, definition, patch, impact }
    const written = await writeChange(tx, scope, { ...change, aboutTable: true })
    if (written === null) return failureReply('conflict')
    const outcome = await activateTable(tx, callerOf(request), own)
    if (outcome !== 'activated') {
      if (outcome === 'invalid_patch')
        logger.error('table change broken', { ...ids, at: i, reason: outcome })
      return failureReply(outcome)
    }
    last = written.versionId
    done.push({ ...written, told })
  }
  return replyOk(doneData(done, batch), steps.length === 0 ? 200 : 201, () => {
    const ms = Math.round(performance.now() - startedAt)
    logger.info('table change', { ...ids, action, view, columns: steps.length, ms })
  })
}

async function decide(request: TableRequest, work: ManyWork): Promise<ProjectReply> {
  const { tx, scope } = request
  const before = await answerBefore(request, work)
  if (before !== null) return before
  if (scope.projectStatus !== 'active') return failureReply('project_archived')
  const wait = await changeWait(tx, scope.projectId, true)
  if (wait !== null) return failureReply('table_change_limit_reached', { retryAfterSeconds: wait })
  const prepared = await work.prepare()
  if (!isOk(prepared)) return 'status' in prepared ? prepared : refuse(request, prepared)
  if (!request.confirmed && prepared.effect !== null) {
    const writer = await findWriter(tx, scope.projectId, prepared.baseId)
    const effect = { ...prepared.effect, endsInstallUndo: writer?.baseId === null }
    return replyOk({ result: 'effect', effect })
  }
  const stopped = await checkLocked(request, work, prepared)
  if (stopped !== null) return stopped
  const settled = work.settle === undefined ? prepared : await work.settle(prepared)
  if (!isOk(settled)) return 'status' in settled ? settled : refuse(request, settled)
  return write(request, work, settled)
}

/** As changeTable: a refusal is logged by id, action and code, never with what was asked for. */
export async function changeMany(request: TableRequest, work: ManyWork): Promise<ProjectReply> {
  const reply = await decide(request, work)
  if (!isOk(reply)) {
    const { userId, projectId } = request.scope
    const { action, view } = work
    const told = { userId, projectId, patchId: request.id, action, view, code: reply.code }
    request.logger.warn('table change refused', told)
  }
  return reply
}
