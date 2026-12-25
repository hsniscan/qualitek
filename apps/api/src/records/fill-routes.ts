// The rules of a table and the records that stand (decision 0030 §5): how many of them would change, and
// writing them all as one operation. Who may ask the engine says (fill-rights.ts); everybody else gets one
// answer, whether there is such a table, whether it has rules and whether they read it.
import type { AppliedFills } from '@qualitek/engine'
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { createAtOnce, type AtOnce } from '../projects/at-once.ts'
import {
  createChangeSlots,
  type ChangeSlotLimits,
  type ChangeSlots,
} from '../projects/change-slots.ts'
import {
  projectRoute,
  replyForbidden,
  replyOk,
  type ProjectReply,
  type ProjectRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import type { RawParams } from '../projects/route-params.ts'
import { recordFunctions, type RecordFunctions } from './record-functions.ts'
import { TYPE } from './routes.ts'
import { samePerson } from './same-person.ts'
import { recordWriteFunctions, type RecordWriteFunctions } from './write-functions.ts'
import { validateApply, type ApplyInput } from './write-input.ts'
import { notApplied } from './write-outcomes.ts'

/** Counts of one person at the same time (decision 0030 §5). */
export const COUNTS_AT_ONCE = 1
/**
 * Counts of all people together: one looks at every record of the table's types and keeps its connection
 * for seconds in a large project.
 */
export const COUNT_SLOTS: ChangeSlotLimits = { slots: 2, queuePerPerson: 1, waitMs: 5000 }

interface OneTable {
  readonly table: string
}
function tableParams({ path }: RawParams): Validated<OneTable> {
  const table = path['table'] ?? ''
  return TYPE.test(table)
    ? { ok: true, value: { table } }
    : { ok: false, fields: [{ field: 'table', rule: 'invalid' }] }
}

export function fillCountRoute(app: Hono<AuthEnv>, scoped: ProjectRouteDeps): void {
  projectRoute<RecordFunctions, undefined, undefined, OneTable>(
    app,
    { ...scoped, records: recordFunctions },
    {
      method: 'get',
      path: '/fills/:table',
      mode: 'read',
      // The rules are for several types; the engine asks for the rights to all of them and to the table.
      access: { kind: 'records' },
      params: tableParams,
      atOnce: createAtOnce(COUNTS_AT_ONCE),
      inAll: createChangeSlots(COUNT_SLOTS),
      handler: async ({ records, scope: { projectStatus }, params: { table } }) => {
        // nothing is written in an archived project, so nobody may put rules to anything there
        const count = projectStatus === 'active' ? await records.countFills(table) : null
        return count === null ? replyForbidden : replyOk(count)
      },
    },
  )
}

function answered(applied: AppliedFills): ProjectReply {
  switch (applied.outcome) {
    case 'applied':
      return replyOk({ operationId: applied.operationId, types: applied.types })
    case 'replayed':
      return replyOk({ operationId: applied.operationId, types: applied.types, replayed: true })
    case 'rules_changed':
      return { ...notApplied('rules_changed'), details: { ...applied.now } }
    default:
      return notApplied(applied.outcome)
  }
}

/** `atOnce`, `inAll`: the places of whatever writes many records. */
export function fillApplyRoute(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  {
    logger,
    ...places
  }: { readonly logger: Logger; readonly atOnce: AtOnce; readonly inAll: ChangeSlots },
): void {
  projectRoute<RecordWriteFunctions, ApplyInput, undefined, OneTable>(
    app,
    { ...scoped, records: recordWriteFunctions },
    {
      method: 'post',
      path: '/fills/:table/apply',
      mode: 'write',
      access: { kind: 'records' },
      params: tableParams,
      validate: validateApply,
      ...places,
      beforeScope: samePerson,
      handler: async ({ records, scope: { projectId }, input, params }) => {
        const applied = await records.applyFills({ ...params, ...input })
        if (applied.outcome === 'applied') logMisfits(logger, projectId, applied.misfits)
        return answered(applied)
      },
    },
  )
}

/** The value of a rule does not fit the field it is for: the record is written without it. */
export function logMisfits(
  logger: Logger,
  projectId: string,
  misfits: readonly { readonly rule: string; readonly path: string }[],
): void {
  if (misfits.length === 0) return
  logger.error('values of rules that their fields do not take', {
    projectId,
    rules: [...new Set(misfits.map(({ rule, path }) => `${rule}: ${path}`))],
  })
}
