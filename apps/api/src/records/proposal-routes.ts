// Values that wait for the yes of the main company (decision 0034 §7): the list of them, the yes and the no, and taking
// back what one has asked for. They are asked for by the routes that write records, with `proposes`.
import { DECIDED_AT_ONCE, PROPOSAL_STATUSES, PROPOSALS_PAGE } from '@qualitek/engine'
import type { ProposalsAsked } from '@qualitek/engine'
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import type { AtOnce } from '../projects/at-once.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import { parseId } from '../projects/ids.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type RecordRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import { logMisfits } from './fill-routes.ts'
import type { RecordFunctions } from './record-functions.ts'
import { typeParams, type OneType } from './record-params.ts'
import { samePerson } from './same-person.ts'
import type { RecordWriteFunctions } from './write-functions.ts'
import { logUnseen } from './unseen.ts'
import { notAccepted, wholeError } from './write-outcomes.ts'

/** Of one request. */
export const WITHDRAWN_AT_ONCE = 400

export interface WithdrawInput {
  readonly person: string
  readonly ids: readonly string[]
}

type Body = Readonly<Record<string, unknown>>

/** Null: one of them is no id, one is there twice, or there are none or too many. */
function idsOf(raw: unknown, most: number): readonly string[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > most) return null
  const ids = new Set(raw.flatMap((id) => parseId(id) ?? []))
  return ids.size === raw.length ? [...ids] : null
}
/** A name nobody knows may be anything, so it is not repeated. */
const unknownIn = (body: Body, known: readonly string[]): readonly string[] =>
  Object.keys(body).every((name) => known.includes(name)) ? [] : ['?']
const invalid = (wrong: readonly string[]): Validated<never> => ({
  ok: false,
  fields: wrong.map((field) => ({ field, rule: 'invalid' })),
})

/** `{ person, ids }` */
export function validateWithdraw(body: Body): Validated<WithdrawInput> {
  const person = parseId(body['person'])
  const ids = idsOf(body['ids'], WITHDRAWN_AT_ONCE)
  const spare = unknownIn(body, ['person', 'ids'])
  if (person !== null && ids !== null && spare.length === 0)
    return { ok: true, value: { person, ids } }
  return invalid([
    ...(person === null ? ['person'] : []),
    ...(ids === null ? ['ids'] : []),
    ...spare,
  ])
}

export interface AcceptInput extends WithdrawInput {
  readonly requestId: string
}

/** `{ requestId, person, ids }`; of one request several parts come, each with the same `requestId`. */
export function validateAccept(body: Body): Validated<AcceptInput> {
  const [requestId, person] = [parseId(body['requestId']), parseId(body['person'])]
  const ids = idsOf(body['ids'], DECIDED_AT_ONCE.values)
  const spare = unknownIn(body, ['requestId', 'person', 'ids'])
  if (requestId !== null && person !== null && ids !== null && spare.length === 0)
    return { ok: true, value: { requestId, person, ids } }
  return invalid([
    ...(requestId === null ? ['requestId'] : []),
    ...(person === null ? ['person'] : []),
    ...(ids === null ? ['ids'] : []),
    ...spare,
  ])
}

export interface RejectInput extends WithdrawInput {
  readonly note?: string
}
/** As the column takes it (0050). */
export const NOTE_LENGTH = 500

/** `{ person, ids, note? }`; a note of nothing but spaces is none. */
export function validateReject(body: Body): Validated<RejectInput> {
  const person = parseId(body['person'])
  const ids = idsOf(body['ids'], DECIDED_AT_ONCE.values)
  const spare = unknownIn(body, ['person', 'ids', 'note'])
  const raw = body['note'] ?? ''
  // the database takes no text with a zero in it
  const note = typeof raw === 'string' && !raw.includes('\0') ? raw.trim() : null
  const isNote = note !== null && note.length <= NOTE_LENGTH
  if (person !== null && ids !== null && isNote && spare.length === 0)
    return { ok: true, value: { person, ids, ...(note === '' ? {} : { note }) } }
  return invalid([
    ...(person === null ? ['person'] : []),
    ...(ids === null ? ['ids'] : []),
    ...(isNote ? [] : ['note']),
    ...spare,
  ])
}

const oneOf = <T extends string>(all: readonly T[], raw: unknown): T | undefined =>
  all.find((one) => one === raw)
const SIDES = ['decide', 'own'] as const
const ASKED = ['side', 'status', 'runId', 'recordIds', 'path', 'like', 'after'] as const
/** As the column takes it (0050). */
const PATH_LENGTH = 200

/** `{ side?, status?, runId?, recordIds?, path?, like?, after? }` */
export function validateProposals(body: Body): Validated<ProposalsAsked> {
  const { path: place } = body
  const isPath = typeof place === 'string' && place.length > 0 && place.length <= PATH_LENGTH
  const value: ProposalsAsked = {
    side: oneOf(SIDES, body['side']),
    status: oneOf(PROPOSAL_STATUSES, body['status']),
    runId: parseId(body['runId']) ?? undefined,
    recordIds: idsOf(body['recordIds'], PROPOSALS_PAGE) ?? undefined,
    path: isPath && !place.includes('\0') ? place : undefined,
    like: parseId(body['like']) ?? undefined,
    after: parseId(body['after']) ?? undefined,
  }
  const wrong = [
    ...ASKED.filter((name) => Object.hasOwn(body, name) && value[name] === undefined),
    ...unknownIn(body, ASKED),
  ]
  return wrong.length === 0 ? { ok: true, value } : invalid(wrong)
}

export function proposalRoutes(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordFunctions>,
  reads: AtOnce,
): void {
  // a POST that reads: the records of a page do not fit in an address
  projectRoute<RecordFunctions, ProposalsAsked, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/proposals/list',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateProposals,
    atOnce: reads,
    handler: async ({ records, grant, input }) => {
      const page = await records.proposals(grant, input)
      return page === null ? replyNotFound : replyOk({ ...page, stamp: await records.stamp() })
    },
  })
  projectRoute<RecordFunctions, undefined, undefined, OneType, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/proposals/count',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    atOnce: reads,
    handler: async ({ records, grant }) =>
      replyOk({ ...(await records.countProposals(grant)), stamp: await records.stamp() }),
  })
  projectRoute<RecordFunctions, undefined, undefined, OneType, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/proposals/groups',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    atOnce: reads,
    handler: async ({ records, grant }) =>
      replyOk({ groups: await records.proposalGroups(grant), stamp: await records.stamp() }),
  })
}

export function decideRoutes(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordWriteFunctions>,
  {
    logger,
    atOnce,
    inAll,
  }: { readonly logger: Logger; readonly atOnce: AtOnce; readonly inAll: ChangeSlots },
): void {
  projectRoute<RecordWriteFunctions, AcceptInput, undefined, OneType, 'update'>(app, deps, {
    method: 'post',
    path: '/records/:type/proposals/accept',
    mode: 'write',
    // who may decide which of them, the engine asks
    access: { kind: 'record', action: 'update', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateAccept,
    atOnce,
    beforeScope: samePerson,
    inAll,
    handler: async ({ records, scope: { projectId }, params: { type }, input }) => {
      const told = await records.accept(type, input)
      if (told === null) return replyNotFound
      if (told.outcome !== 'accepted') {
        if (told.outcome === 'time_zone_unknown')
          logger.error('the time zone of a project is not known here', { projectId })
        return notAccepted(told.outcome)
      }
      const { operationId, written, already, skipped, refused, misfits } = told
      logUnseen(logger, { projectId, type }, refused)
      logMisfits(logger, projectId, misfits)
      return replyOk({ operationId, written, already, skipped })
    },
  })
  projectRoute<RecordWriteFunctions, RejectInput, undefined, OneType, 'update'>(app, deps, {
    method: 'post',
    path: '/records/:type/proposals/reject',
    mode: 'write',
    access: { kind: 'record', action: 'update', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateReject,
    atOnce,
    beforeScope: samePerson,
    handler: async ({ records, params: { type }, input }) => {
      const told = await records.reject(type, input)
      if (told === null) return replyNotFound
      if (told.outcome !== 'rejected') return wholeError(told.outcome)
      return replyOk({ rejected: told.rejected, skipped: told.skipped })
    },
  })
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
