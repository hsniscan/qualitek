// Values that wait for the yes of the main company (decision 0034 §7): taking back what one has asked for. They are asked
// for by the routes that write records, with `proposes`.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { AtOnce } from '../projects/at-once.ts'
import { parseId } from '../projects/ids.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type RecordRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import { typeParams, type OneType } from './record-params.ts'
import { samePerson } from './same-person.ts'
import type { RecordWriteFunctions } from './write-functions.ts'
import { wholeError } from './write-outcomes.ts'

/** Of one request. */
export const WITHDRAWN_AT_ONCE = 400

export interface WithdrawInput {
  readonly person: string
  readonly ids: readonly string[]
}

/** `{ person, ids }` */
export function validateWithdraw(body: Record<string, unknown>): Validated<WithdrawInput> {
  const { person: who, ids: raw, ...spare } = body
  const person = parseId(who)
  const all: readonly unknown[] = Array.isArray(raw) ? raw : []
  const ids = [...new Set(all.slice(0, WITHDRAWN_AT_ONCE + 1).flatMap((id) => parseId(id) ?? []))]
  const isRight = ids.length > 0 && ids.length === all.length
  const wrong = [
    ...(person === null ? ['person'] : []),
    ...(isRight && ids.length <= WITHDRAWN_AT_ONCE ? [] : ['ids']),
    ...(Object.keys(spare).length > 0 ? ['?'] : []),
  ]
  if (person !== null && wrong.length === 0) return { ok: true, value: { person, ids } }
  return { ok: false, fields: wrong.map((field) => ({ field, rule: 'invalid' })) }
}

export function withdrawRoute(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordWriteFunctions>,
  atOnce: AtOnce,
): void {
  projectRoute<RecordWriteFunctions, WithdrawInput, undefined, OneType, 'update'>(app, deps, {
    method: 'post',
    path: '/records/:type/proposals/withdraw',
    mode: 'write',
    // a value is asked for by who may change records of the type; whose it is, the engine asks
    access: { kind: 'record', action: 'update', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateWithdraw,
    atOnce,
    beforeScope: samePerson,
    handler: async ({ records, params: { type }, input }) => {
      const taken = await records.withdraw(type, input)
      if (taken === null) return replyNotFound
      if (taken.outcome !== 'withdrawn') return wholeError(taken.outcome)
      return replyOk({ withdrawn: taken.withdrawn, skipped: taken.skipped })
    },
  })
}
