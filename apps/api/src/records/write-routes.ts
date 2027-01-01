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
  type SkippedRecord,
  type Wrote,
} from '@qualitek/engine'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { createAtOnce } from '../projects/at-once.ts'
import type { ChangeSlotLimits, ChangeSlots } from '../projects/change-slots.ts'
import { parseId } from '../projects/ids.ts'
import {
  projectRoute,
  replyForbidden,
  replyNotFound,
  replyOk,
  type ProjectReply,
  type ProjectRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import type { RawParams } from '../projects/route-params.ts'
import { bindRoute } from './bind-routes.ts'
import { fillApplyRoute, logMisfits } from './fill-routes.ts'
import { decideRoutes, withdrawRoute } from './proposal-routes.ts'
import { withSets } from './row-can.ts'
import { samePerson } from './same-person.ts'
import { logUnseen } from './unseen.ts'
import { oneRecordParams, typeParams, type OneRecord, type OneType } from './record-params.ts'
import {
  recordWriteFunctions,
  type RecordWriteFunctions,
  type WriteGrant,
} from './write-functions.ts'
import {
  validateApprove,
  validateBatch,
  validateCreate,
  validateDelete,
  validateRestore,
  validateUndo,
  validateUpdate,
  type OneInput,
  type TypedInput,
  type UndoInput,
  type WriteInput,
} from './write-input.ts'
import {
  ID_TAKEN,
  notUndone,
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
 * writes many takes one of these too. Two of a person may wait: the one request that gets here and a part of
 * the demo project they open (decision 0026 §5).
 */
export const BATCH_SLOTS: ChangeSlotLimits = { slots: 4, queuePerPerson: 2, waitMs: 5000 }

type Written = Extract<Wrote, { readonly outcome: 'written' }>
type Replayed = Extract<Wrote, { readonly outcome: 'replayed' }>

interface Answers {
  readonly written: (wrote: Written) => Promise<ProjectReply>
  readonly replayed: (wrote: Replayed) => Promise<ProjectReply>
}

/** One request that writes: what its handler was given. */
interface Work {
  readonly records: RecordWriteFunctions
  /** For every type and everything the request does with it. */
  readonly grants: readonly WriteGrant[]
  readonly input: WriteInput & { readonly records: readonly TypedInput[] }
  readonly projectId: string
}

/** A record that does not say its type is of the one in the address. */
const typed = (type: string, input: WriteInput): Work['input'] => ({
  ...input,
  records: input.records.map((record) => ({ type, ...record })),
})

/** What is said of records of a request, by the type the request gives each. */
function byType<T extends { readonly id: string }>(
  asked: readonly TypedInput[],
  said: readonly T[],
): ReadonlyMap<string, readonly T[]> {
  const types = new Map(asked.map(({ id, type }) => [id, type]))
  return Map.groupBy(
    said.filter(({ id }) => types.has(id)),
    ({ id }) => types.get(id) ?? '',
  )
}

/** Runs the request; what is about it as a whole is answered here. */
async function answered(logger: Logger, work: Work, answers: Answers): Promise<ProjectReply> {
  const { records, grants, input, projectId } = work
  let wrote: Wrote
  try {
    wrote = await records.write(grants, input)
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
  for (const [type, refused] of byType(input.records, wrote.refused))
    logUnseen(logger, { projectId, type }, refused)
  logMisfits(logger, projectId, wrote.misfits)
  return answers.written(wrote)
}

/** The records that have the keys others asked for, each of the type of who asked; those the person sees. */
async function holders(
  { records, input }: Work,
  refused: readonly RowRefused[],
): Promise<HolderOf> {
  const found = new Map<string, string | null>()
  for (const [type, some] of byType(input.records, refused)) {
    const ids = [...new Set(some.flatMap(({ takenBy }) => takenBy ?? []))]
    for (const { id, key } of await records.now(type, ids, [])) found.set(id, key)
  }
  return ({ takenBy }) =>
    takenBy !== null && found.has(takenBy) ? { id: takenBy, key: found.get(takenBy) ?? null } : null
}

/** What the person needs to go on: the record as it is now, or what keeps it from being deleted. */
async function about(
  { records, input: { columns } }: Work,
  type: string,
  { id, code }: RowRefused,
): Promise<{ readonly record: ReadRecord } | LinkedBy | null> {
  if (code === 'record_linked') return records.linkedBy(id)
  if (code !== 'version_conflict') return null
  const [record] = await records.now(type, [id], columns)
  return record === undefined ? null : { record }
}

/** What waits for a yes now, and where nothing does any longer (decision 0034 §7), for a page that knows of it. */
const asked = (
  { proposes = false }: Work['input'],
  wrote: Written | Replayed,
): Partial<Pick<Written, 'proposed' | 'withdrawn'>> => {
  if (!proposes) return {}
  const withdrawn = 'withdrawn' in wrote ? wrote.withdrawn : undefined
  return { proposed: wrote.proposed, ...(withdrawn && { withdrawn }) }
}

/** `status`: of the answer to a request that was not sent before. */
function answerForOne(
  logger: Logger,
  work: Work & { readonly type: string },
  status: 200 | 201,
): Promise<ProjectReply> {
  const { records, input, type } = work
  const ids = input.records.map(({ id }) => id)
  // of a record the person no longer sees nothing is said, not even that it is there
  const now = async (): Promise<object | null> =>
    (await records.now(type, ids, input.columns))[0] ?? null
  return answered(logger, work, {
    written: async (wrote) => {
      const { operationId, refused, warnings, notRestored } = wrote
      const [wrong] = refused
      if (wrong !== undefined) {
        const holderOf = await holders(work, refused)
        return rowError(wrong, holderOf, await about(work, type, wrong))
      }
      const lost = notRestored.length === 0 ? {} : { notRestored }
      const more = { ...lost, ...asked(input, wrote) }
      return replyOk({ operationId, record: await now(), warnings, ...more }, status)
    },
    replayed: async (wrote) =>
      wrote.notWritten.length > 0
        ? REQUEST_TAKEN
        : replyOk({
            ...{ operationId: wrote.operationId, record: await now(), warnings: [] },
            ...{ replayed: true, ...asked(input, wrote) },
          }),
  })
}

/** Those of the records of the request that the person sees, in its order. */
async function nowOf(
  { records, input }: Work,
  written: readonly string[],
): Promise<readonly ReadRecord[]> {
  const found = new Map<string, ReadRecord>()
  const said = written.map((id) => ({ id }))
  for (const [type, some] of byType(input.records, said)) {
    const ids = some.map(({ id }) => id)
    for (const record of await records.now(type, ids, input.columns)) found.set(record.id, record)
  }
  return input.records.flatMap(({ id }) => found.get(id) ?? [])
}

function answerForMany(logger: Logger, work: Work): Promise<ProjectReply> {
  return answered(logger, work, {
    written: async (wrote) => {
      const { operationId, written, unchanged, versions, refused, warnings } = wrote
      // true of the type and so of every record of it; those of another type are not written either
      const closed = refused.find(({ code }) => code === 'type_not_ready')
      if (closed !== undefined) return rowError(closed, () => null)
      const holderOf = await holders(work, refused)
      const withVersion = (ids: readonly string[]): readonly object[] =>
        ids.map((id) => ({ id, version: versions.get(id) }))
      return replyOk({
        operationId,
        written: withVersion(written),
        unchanged: withVersion(unchanged),
        skipped: refused.map((one) => skippedRow(one, holderOf)),
        warnings,
        ...asked(work.input, wrote),
      })
    },
    replayed: async (wrote) => {
      const { operationId, written, notWritten } = wrote
      const { rows, writableSets } = withSets(await nowOf(work, written))
      return replyOk({
        ...{ operationId, replayed: true, notWritten, warnings: [] },
        ...{ records: rows, writableSets, ...asked(work.input, wrote) },
      })
    },
  })
}

/** The right each thing needs that a request may do with many records. */
const RIGHT = { create: 'create', update: 'update', delete: 'delete', restore: 'delete' } as const

/** Null: the person has not every right that is needed for what is done with these, all of one type. */
function grantsFor(
  access: Access,
  type: string,
  records: readonly TypedInput[],
): readonly WriteGrant[] | null {
  const rights = [...new Set(records.map(({ op }) => RIGHT[op]))]
  const grants = rights.flatMap((right) => (access.record(type, right) as WriteGrant | null) ?? [])
  return grants.length < rights.length ? null : grants
}

/**
 * The rights to everything a request does, or why nothing of it is written, as the route of one type answers it
 * (decision 0014 §3): a type the person does not read is not there, and that is said before a right that is missing
 * for another one. The type of the address is read even when no record is of it.
 */
function grantsForAll(
  access: Access,
  type: string,
  records: readonly TypedInput[],
): readonly WriteGrant[] | ProjectReply {
  const asked = [...Map.groupBy(records, (record) => record.type)]
  const types = [type, ...asked.map(([one]) => one)]
  if (types.some((one) => access.record(one, 'read') === null)) return replyNotFound
  const grants = asked.map(([one, some]) => grantsFor(access, one, some))
  return grants.includes(null) ? replyForbidden : grants.flatMap((some) => some ?? [])
}

/** What stays as it is, each record with its number: of one the person does not see there is none. */
async function skippedWithKeys(
  { names }: RecordWriteFunctions,
  skipped: readonly SkippedRecord[],
): Promise<readonly object[]> {
  const keys = new Map<string, string>()
  for (const [type, some] of Map.groupBy(skipped, (one) => one.type)) {
    const ids = [...new Set(some.map(({ id }) => id))]
    for (const [id, key] of await names(type, ids)) keys.set(id, key)
  }
  return skipped.map(({ type, id, code, whole, fields }) => ({
    ...{ type, id, key: keys.get(id) ?? null, code, whole, fields },
  }))
}

interface OneOperation {
  readonly operationId: string
}
function operationParams({ path }: RawParams): Validated<OneOperation> {
  const operationId = parseId(path['operationId'])
  return operationId === null
    ? { ok: false, fields: [{ field: 'operationId', rule: 'invalid' }] }
    : { ok: true, value: { operationId } }
}

export function recordWriteRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  { logger, allBatches }: { readonly logger: Logger; readonly allBatches: ChangeSlots },
): void {
  const deps = { ...scoped, records: recordWriteFunctions }
  const [writes, batches] = [createAtOnce(WRITES_AT_ONCE), createAtOnce(BATCHES_AT_ONCE)]
  fillApplyRoute(app, scoped, { logger, atOnce: batches, inAll: allBatches })
  withdrawRoute(app, deps, writes)
  decideRoutes(app, deps, { logger, atOnce: batches, inAll: allBatches })
  bindRoute(app, deps, { logger, atOnce: batches, inAll: allBatches })

  projectRoute<RecordWriteFunctions, WriteInput, undefined, OneType, 'create'>(app, deps, {
    method: 'post',
    path: '/records/:type/create',
    mode: 'write',
    access: { kind: 'record', action: 'create', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateCreate,
    atOnce: writes,
    beforeScope: samePerson,
    handler: ({ records, grant, scope: { projectId }, input, params: { type } }) => {
      const work = { records, grants: [grant], input: typed(type, input), type, projectId }
      return answerForOne(logger, work, 201)
    },
  })

  type Right = 'update' | 'delete'
  const oneRecord = (
    verb: 'update' | 'delete' | 'restore' | 'doubt',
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
      beforeScope: samePerson,
      handler: ({ records, grant, scope: { projectId }, input: { of, ...frame }, params }) => {
        const { type, id } = params
        const input = typed(type, { ...frame, records: [of(id)] })
        const work = { records, grants: [grant as WriteGrant], input, type, projectId }
        return answerForOne(logger, work, 200)
      },
    })
  }
  oneRecord('update', 'update', validateUpdate)
  // that a doubtful value is right, or no longer (decision 0034 §4c)
  oneRecord('doubt', 'update', validateApprove)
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
    beforeScope: samePerson,
    inAll: allBatches,
    handler: ({ records, access, scope: { projectId }, input: asked, params: { type } }) => {
      const input = typed(type, asked)
      const grants = grantsForAll(access, type, input.records)
      if ('ok' in grants) return Promise.resolve(grants)
      return answerForMany(logger, { records, grants, input, projectId })
    },
  })

  projectRoute<RecordWriteFunctions, UndoInput, undefined, OneOperation>(app, deps, {
    method: 'post',
    path: '/operations/:operationId/revert',
    mode: 'write',
    // What the operation did says which rights it takes; the engine asks for them, record by record.
    access: { kind: 'records', people: true },
    params: operationParams,
    validate: validateUndo,
    // it writes as many records as a request that writes many
    atOnce: batches,
    beforeScope: samePerson,
    inAll: allBatches,
    handler: async ({
      records,
      scope: { projectId },
      input: { record: asked, ...frame },
      params,
    }) => {
      const undid = await records.undo({ ...params, ...frame })
      // Which one to show the page says, and `now` whether this person sees it, and what of it.
      const shown = async (): Promise<object> => {
        if (asked === null) return {}
        const [record = null] = await records.now(asked.type, [asked.id], asked.columns)
        return { record }
      }
      if (undid.outcome === 'replayed') {
        const { operationId, records: reverted } = undid
        return replyOk({
          ...{ operationId, reverted, skipped: [], replayed: true },
          ...(await shown()),
        })
      }
      if (undid.outcome !== 'reverted') {
        if (undid.outcome === 'time_zone_unknown')
          logger.error('the time zone of a project is not known here', { projectId })
        return notUndone(undid.outcome)
      }
      const { operationId, records: reverted, skipped } = undid
      return replyOk({
        ...{ operationId, reverted, skipped: await skippedWithKeys(records, skipped) },
        ...(await shown()),
      })
    },
  })
}
