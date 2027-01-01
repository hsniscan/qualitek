// Linking a text that fits no record on many records at once (decision 0034 §4a, the third way): one route that asks
// which record is meant and where the text stands, and one that links, part by part, as one operation.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import type { AtOnce } from '../projects/at-once.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import { projectRoute, replyOk, type RecordRouteDeps } from '../projects/project-route.ts'
import { validateBind, validateBindCheck, type BindInput, type CheckInput } from './bind-input.ts'
import { logMisfits } from './fill-routes.ts'
import { replyRefused } from './outcomes.ts'
import type { RecordFunctions } from './record-functions.ts'
import { typeParams, type OneType } from './record-params.ts'
import { samePerson } from './same-person.ts'
import { logUnseen } from './unseen.ts'
import type { RecordWriteFunctions } from './write-functions.ts'
import { notBound } from './write-outcomes.ts'

/**
 * A POST that reads: the text belongs neither in an address nor in the log. Whether the person writes the field, the
 * engine asks.
 */
export function bindCheckRoute(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordFunctions>,
  reads: AtOnce,
): void {
  projectRoute<RecordFunctions, CheckInput, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/texts/bind/check',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateBindCheck,
    atOnce: reads,
    handler: async ({ records, input, params: { type } }) => {
      const checked = await records.checkBind({ type, ...input })
      if (!checked.ok) return replyRefused(checked)
      const { candidates, more, describe, seen, total, items, opens } = checked
      return replyOk({
        ...{ candidates, more, ...(describe === undefined ? {} : { describe }) },
        ...{ seen, total, items, ...(opens === undefined ? {} : { opens }) },
        stamp: await records.stamp(),
      })
    },
  })
}

export function bindRoute(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordWriteFunctions>,
  {
    logger,
    atOnce,
    inAll,
  }: { readonly logger: Logger; readonly atOnce: AtOnce; readonly inAll: ChangeSlots },
): void {
  projectRoute<RecordWriteFunctions, BindInput, undefined, OneType, 'update'>(app, deps, {
    method: 'post',
    path: '/records/:type/texts/bind',
    mode: 'write',
    access: { kind: 'record', action: 'update', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateBind,
    atOnce,
    beforeScope: samePerson,
    inAll,
    handler: async ({ records, scope: { projectId }, input, params: { type } }) => {
      const bound = await records.bindTexts({ type, ...input })
      if (bound.outcome === 'field_refused') return replyRefused(bound.refused)
      if (bound.outcome !== 'bound') {
        if (bound.outcome === 'time_zone_unknown')
          logger.error('the time zone of a project is not known here', { projectId })
        return notBound(bound.outcome)
      }
      const { operationId, written, skipped, replayed, refused, misfits } = bound
      logUnseen(logger, { projectId, type }, refused)
      logMisfits(logger, projectId, misfits)
      return replyOk({ operationId, written, skipped, ...(replayed ? { replayed: true } : {}) })
    },
  })
}
