// Writing records (decision 0019 §1, §4): one record, and many in one operation. The project is locked
// by the scope and the rows by the engine; when somebody else is in the way the whole handler runs
// again (RestartScope), so nothing in it may count or remember.
import type { Hono } from 'hono'
import { IdTakenError, type Created, type RecordGrant, type RowRefused } from '@qualitek/engine'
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
import type { RawParams } from '../projects/route-params.ts'
import { TYPE } from './routes.ts'
import { recordWriteFunctions, type RecordWriteFunctions } from './write-functions.ts'
import { validateBatch, validateCreate, type CreateInput } from './write-input.ts'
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

interface OfType {
  readonly type: string
}

function typeParams({ path }: RawParams): Validated<OfType> {
  const type = path['type'] ?? ''
  return TYPE.test(type)
    ? { ok: true, value: { type } }
    : { ok: false, fields: [{ field: 'type', rule: 'invalid' }] }
}

type Written = Extract<Created, { readonly outcome: 'written' }>
type Replayed = Extract<Created, { readonly outcome: 'replayed' }>

interface Answers {
  readonly written: (created: Written) => Promise<ProjectReply>
  readonly replayed: (created: Replayed) => Promise<ProjectReply>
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

export function recordWriteRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  { logger }: { readonly logger: Logger },
): void {
  const deps = { ...scoped, records: recordWriteFunctions }
  const [writes, batches] = [createAtOnce(WRITES_AT_ONCE), createAtOnce(BATCHES_AT_ONCE)]
  const allBatches = createChangeSlots(BATCH_SLOTS)

  const open = async (
    records: RecordWriteFunctions,
    grant: RecordGrant<'create'>,
    input: CreateInput,
    projectId: string,
    answers: Answers,
  ): Promise<ProjectReply> => {
    let created: Created
    try {
      created = await records.open(grant, input)
    } catch (error) {
      if (error instanceof IdTakenError) return ID_TAKEN
      throw error
    }
    if (created.outcome === 'replayed') return answers.replayed(created)
    if (created.outcome !== 'written') {
      if (created.outcome === 'time_zone_unknown')
        logger.error('the time zone of a project is not known here', { projectId })
      return wholeError(created.outcome)
    }
    logUnseen(logger, { projectId, type: grant.type }, created.refused)
    return answers.written(created)
  }

  /** The records that have the keys others asked for; asked for the ones the person sees. */
  const holders = async (
    records: RecordWriteFunctions,
    type: string,
    refused: readonly RowRefused[],
  ): Promise<HolderOf> => {
    const ids = [...new Set(refused.flatMap(({ takenBy }) => takenBy ?? []))]
    const found = new Map((await records.now(type, ids, [])).map((r) => [r.id, r.key]))
    return ({ takenBy }) =>
      takenBy !== null && found.has(takenBy)
        ? { id: takenBy, key: found.get(takenBy) ?? null }
        : null
  }

  projectRoute<RecordWriteFunctions, CreateInput, undefined, OfType, 'create'>(app, deps, {
    method: 'post',
    path: '/records/:type/create',
    mode: 'write',
    access: { kind: 'record', action: 'create', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateCreate,
    atOnce: writes,
    handler: ({ records, grant, scope, input, params: { type } }) => {
      const now = async (ids: readonly string[]): Promise<object | null> =>
        (await records.now(type, ids, input.columns))[0] ?? null
      return open(records, grant, input, scope.projectId, {
        written: async ({ operationId, written, refused, warnings }) => {
          const [wrong] = refused
          if (wrong !== undefined) return rowError(wrong, await holders(records, type, refused))
          return replyOk({ operationId, record: await now(written), warnings }, 201)
        },
        replayed: async ({ operationId, notWritten }) => {
          if (notWritten.length > 0) return REQUEST_TAKEN
          const record = await now(input.records.map(({ id }) => id))
          return replyOk({ operationId, record, warnings: [], replayed: true })
        },
      })
    },
  })

  projectRoute<RecordWriteFunctions, CreateInput, undefined, OfType>(app, deps, {
    method: 'post',
    path: '/records/:type/batch',
    mode: 'write',
    // One request opens and, with 5-4b, changes and deletes: which rights it needs its items say.
    access: { kind: 'records' },
    params: typeParams,
    validate: validateBatch,
    atOnce: batches,
    inAll: allBatches,
    handler: async ({ records, access, scope, input, params: { type } }) => {
      if (access.record(type, 'read') === null) return replyNotFound
      const grant = access.record(type, 'create')
      if (grant === null) return replyForbidden
      return open(records, grant, input, scope.projectId, {
        written: async ({ operationId, written, refused, warnings }) => {
          // true of the type and so of every record
          const closed = refused.find(({ code }) => code === 'type_not_ready')
          if (closed !== undefined) return rowError(closed, () => null)
          const holderOf = await holders(records, type, refused)
          return replyOk({
            operationId,
            written: written.map((id) => ({ id, version: 1 })),
            skipped: refused.map((one) => skippedRow(one, holderOf)),
            warnings,
          })
        },
        replayed: async ({ operationId, written, notWritten }) =>
          replyOk({
            ...{ operationId, replayed: true, notWritten, warnings: [] },
            records: await records.now(type, written, input.columns),
          }),
      })
    },
  })
}
