// Writing records (decision 0019 §1, §4): one record, and many in one operation. The project is locked
// by the scope and the rows by the engine; when somebody else is in the way the whole handler runs
// again (RestartScope), so nothing in it may count or remember.
import type { Hono } from 'hono'
import {
  IdTakenError,
  type Access,
  type LinkedBy,
  type ReadRecord,
  type RowRefused,
  type Wrote,
} from '@qualitek/engine'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { createAtOnce } from '../projects/at-once.ts'
import { createChangeSlots, type ChangeSlotLimits } from '../projects/change-slots.ts'
import {
  projectRoute,
  replyForbidden,
  replyNotFound,
  replyOk,
  type ProjectReply,
  type ProjectRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import { withSets } from './row-can.ts'
import { oneRecordParams, typeParams, type OneRecord, type OneType } from './routes.ts'
import {
  recordWriteFunctions,
  type RecordWriteFunctions,
  type WriteGrant,
} from './write-functions.ts'
import {
  validateBatch,
  validateCreate,
  validateDelete,
  validateRestore,
  validateUpdate,
  type OneInput,
  type RecordInput,
  type WriteInput,
} from './write-input.ts'
import {
  ID_TAKEN,
  REQUEST_TAKEN,
  rowError,
  skippedRow,
  wholeError,
  type HolderOf,
} from './write-outcomes.ts'

/** Requests of one person that write one record, and that write many, at the same time (decision 0019 §1). */
export const WRITES_AT_ONCE = 3
export const BATCHES_AT_ONCE = 1
/**
 * Requests of all people together that write many, of the ten connections of the pool; the others wait
 * in memory (decision 0018 §4). Ten of them left no connection for the other companies. Whatever else
 * writes many takes one of these too. One of a person waits, because no more than one gets here.
 */
export const BATCH_SLOTS: ChangeSlotLimits = { slots: 4, queuePerPerson: 1, waitMs: 5000 }

type Written = Extract<Wrote, { readonly outcome: 'written' }>
type Replayed = Extract<Wrote, { readonly outcome: 'replayed' }>

interface Answers {
  readonly written: (wrote: Written) => Promise<ProjectReply>
  readonly replayed: (wrote: Replayed) => Promise<ProjectReply>
}

/** One request that writes: what its handler was given. */
interface Work {
  readonly records: RecordWriteFunctions
  readonly grant: WriteGrant
  readonly input: WriteInput
  readonly projectId: string
}

/** A field the person does not see and that keeps a record back: only the log may name it. */
export function logUnseen(
  logger: Logger,
  at: { readonly projectId: string; readonly type: string },
  refused: readonly RowRefused[],
): void {
  const paths = [...new Set(refused.flatMap((one) => one.forLog().map(({ path }) => path)))]
  if (paths.length > 0)
    logger.info('records kept back by fields the person does not see', { ...at, paths })
}

/** Runs the request; what is about it as a whole is answered here. */
async function answered(logger: Logger, work: Work, answers: Answers): Promise<ProjectReply> {
  const { records, grant, input, projectId } = work
  let wrote: Wrote
  try {
    wrote = await records.write(grant, input)
  } catch (error) {
    if (error instanceof IdTakenError) return ID_TAKEN
    throw error
  }
  if (wrote.outcome === 'replayed') return answers.replayed(wrote)
  if (wrote.outcome !== 'written') {
    if (wrote.outcome === 'time_zone_unknown')
      logger.error('the time zone of a project is not known here', { projectId })
    return wholeError(wrote.outcome)
  }
  logUnseen(logger, { projectId, type: grant.type }, wrote.refused)
  return answers.written(wrote)
}

/** The records that have the keys others asked for; asked for the ones the person sees. */
async function holders(
  records: RecordWriteFunctions,
  type: string,
  refused: readonly RowRefused[],
): Promise<HolderOf> {
  const ids = [...new Set(refused.flatMap(({ takenBy }) => takenBy ?? []))]
  const found = new Map((await records.now(type, ids, [])).map((r) => [r.id, r.key]))
  return ({ takenBy }) =>
    takenBy !== null && found.has(takenBy) ? { id: takenBy, key: found.get(takenBy) ?? null } : null
}

/** What the person needs to go on: the record as it is now, or what keeps it from being deleted. */
async function about(
  { records, grant: { type }, input: { columns } }: Work,
  { id, code }: RowRefused,
): Promise<{ readonly record: ReadRecord } | LinkedBy | null> {
  if (code === 'record_linked') return records.linkedBy(id)
  if (code !== 'version_conflict') return null
  const [record] = await records.now(type, [id], columns)
  return record === undefined ? null : { record }
}

/** `status`: of the answer to a request that was not sent before. */
function answerForOne(logger: Logger, work: Work, status: 200 | 201): Promise<ProjectReply> {
  const { records, input, grant } = work
  const ids = input.records.map(({ id }) => id)
  // of a record the person no longer sees nothing is said, not even that it is there
  const now = async (): Promise<object | null> =>
    (await records.now(grant.type, ids, input.columns))[0] ?? null
  return answered(logger, work, {
    written: async ({ operationId, refused, warnings, notRestored }) => {
      const [wrong] = refused
      if (wrong !== undefined) {
        const holderOf = await holders(records, grant.type, refused)
        return rowError(wrong, holderOf, await about(work, wrong))
      }
      const lost = notRestored.length === 0 ? {} : { notRestored }
      return replyOk({ operationId, record: await now(), warnings, ...lost }, status)
    },
    replayed: async ({ operationId, notWritten }) =>
      notWritten.length > 0
        ? REQUEST_TAKEN
        : replyOk({ operationId, record: await now(), warnings: [], replayed: true }),
  })
}

function answerForMany(logger: Logger, work: Work): Promise<ProjectReply> {
  const { records, input, grant } = work
  return answered(logger, work, {
    written: async ({ operationId, written, unchanged, versions, refused, warnings }) => {
      // true of the type and so of every record
      const closed = refused.find(({ code }) => code === 'type_not_ready')
      if (closed !== undefined) return rowError(closed, () => null)
      const holderOf = await holders(records, grant.type, refused)
      const withVersion = (ids: readonly string[]): readonly object[] =>
        ids.map((id) => ({ id, version: versions.get(id) }))
      return replyOk({
        operationId,
        written: withVersion(written),
        unchanged: withVersion(unchanged),
        skipped: refused.map((one) => skippedRow(one, holderOf)),
        warnings,
      })
    },
    replayed: async ({ operationId, written, notWritten }) => {
      const { rows, writableSets } = withSets(await records.now(grant.type, written, input.columns))
      return replyOk({
        ...{ operationId, replayed: true, notWritten, warnings: [] },
        ...{ records: rows, writableSets },
      })
    },
  })
}

/** The right each thing needs that a request may do with many records. */
const RIGHT = { create: 'create', update: 'update', delete: 'delete', restore: 'delete' } as const

/** Null: the person has not every right the request needs; nothing of it is written then. */
function grantFor(
  access: Access,
  type: string,
  records: readonly RecordInput[],
): WriteGrant | null {
  const grants = [...new Set(records.map(({ op }) => RIGHT[op]))].map(
    (right) => access.record(type, right) as WriteGrant | null,
  )
  const [first = null] = grants
  return grants.includes(null) ? null : first
}

export function recordWriteRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  { logger }: { readonly logger: Logger },
): void {
  const deps = { ...scoped, records: recordWriteFunctions }
  const [writes, batches] = [createAtOnce(WRITES_AT_ONCE), createAtOnce(BATCHES_AT_ONCE)]
  const allBatches = createChangeSlots(BATCH_SLOTS)

  projectRoute<RecordWriteFunctions, WriteInput, undefined, OneType, 'create'>(app, deps, {
    method: 'post',
    path: '/records/:type/create',
    mode: 'write',
    access: { kind: 'record', action: 'create', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateCreate,
    atOnce: writes,
    handler: ({ records, grant, scope: { projectId }, input }) =>
      answerForOne(logger, { records, grant, input, projectId }, 201),
  })

  type Right = 'update' | 'delete'
  const oneRecord = (
    verb: 'update' | 'delete' | 'restore',
    action: Right,
    validate: (body: Record<string, unknown>) => Validated<OneInput>,
  ): void => {
    projectRoute<RecordWriteFunctions, OneInput, undefined, OneRecord, Right>(app, deps, {
      method: 'post',
      path: `/records/:type/:id/${verb}`,
      mode: 'write',
      access: { kind: 'record', action, type: ({ params }) => params.type },
      params: oneRecordParams,
      validate,
      atOnce: writes,
      handler: ({ records, grant, scope: { projectId }, input: { of, ...frame }, params }) => {
        const input = { ...frame, records: [of(params.id)] }
        return answerForOne(logger, { records, grant: grant as WriteGrant, input, projectId }, 200)
      },
    })
  }
  oneRecord('update', 'update', validateUpdate)
  oneRecord('delete', 'delete', validateDelete)
  oneRecord('restore', 'delete', validateRestore)

  projectRoute<RecordWriteFunctions, WriteInput, undefined, OneType>(app, deps, {
    method: 'post',
    path: '/records/:type/batch',
    mode: 'write',
    // One request opens, changes and deletes: which rights it needs its items say.
    access: { kind: 'records' },
    params: typeParams,
    validate: validateBatch,
    atOnce: batches,
    inAll: allBatches,
    handler: ({ records, access, scope: { projectId }, input, params: { type } }) => {
      if (access.record(type, 'read') === null) return Promise.resolve(replyNotFound)
      const grant = grantFor(access, type, input.records)
      if (grant === null) return Promise.resolve(replyForbidden)
      return answerForMany(logger, { records, grant, input, projectId })
    },
  })
}
