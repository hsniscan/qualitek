// The records of a project (decision 0019 §1). The gate asks for the right to read the type, the record
// functions leave out what of a record is closed to the person; nothing is decided here.
import { readGrants } from '@qualitek/engine'
import type { Access, ListGrants, ListRefused, RecordGrant, SearchRequest } from '@qualitek/engine'
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { createAtOnce } from '../projects/at-once.ts'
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
import {
  validateCount,
  validateList,
  validateOptions,
  validateSearch,
  type CountInput,
  type ListInput,
  type OptionsInput,
} from './input.ts'
import { bindCheckRoute } from './bind-routes.ts'
import type { ExportMarks } from './export-marks.ts'
import { exportRoutes } from './export-routes.ts'
import { proposalRoutes } from './proposal-routes.ts'
import { cardRoutes } from './card-routes.ts'
import { replyRefused } from './outcomes.ts'
import { oneRecordParams, typeParams, type OneRecord, type OneType } from './record-params.ts'
import { recordFunctions, type RecordFunctions } from './record-functions.ts'
import { withSets } from './row-can.ts'
import { samePerson } from './same-person.ts'
import { textRoutes } from './texts.ts'

/**
 * How many requests that read records one person has running at the same time. Six of each of four
 * people kept another company waiting for 700 ms, three of each for 135 (decision 0019 §1).
 */
export const READS_AT_ONCE = 3

/** What a handler of a list was given. */
interface ListWork {
  readonly access: Access
  readonly grant: RecordGrant<'read'>
  readonly input: CountInput
}

/**
 * The gate asks a route that reads for `read` alone; the bin is for whoever may also delete. Null: not
 * for this person.
 */
function grantsOf({ access, grant, input }: ListWork): ListGrants | null {
  if (!input.deleted) return { read: grant }
  const bin = access.record(grant.type, 'delete')
  return bin && { read: grant, bin }
}

/** How much of a history is given at once, and how much at most. */
const PAGE = { usual: 50, most: 200 }
interface OldestFirst {
  readonly limit: number
  /** What the last page has given as its `next`. */
  readonly before: string | undefined
}
const LIMIT = /^[1-9]\d{0,2}$/

/** `?limit=50&before=<id>`: each at most once, and nothing else. */
export function pageParams({ query }: Pick<RawParams, 'query'>): Validated<OldestFirst> {
  const { limit = [], before = [], ...more } = query
  const [asked = String(PAGE.usual), from] = [limit[0], before[0]]
  const id = from === undefined ? undefined : parseId(from)
  const isLimit = limit.length < 2 && LIMIT.test(asked) && Number(asked) <= PAGE.most
  const wrong = [
    ...(isLimit ? [] : ['limit']),
    ...(before.length > 1 || id === null ? ['before'] : []),
    // a name nobody knows may be anything, so it is not repeated
    ...(Object.keys(more).length > 0 ? ['?'] : []),
  ]
  if (wrong.length === 0)
    return { ok: true, value: { limit: Number(asked), before: id ?? undefined } }
  return { ok: false, fields: wrong.map((field) => ({ field, rule: 'invalid' })) }
}

interface OperationsAsked extends OldestFirst {
  /** Only what was written into many records at once. */
  readonly bulk: boolean
}
/** As pageParams, and `bulk=true`. */
export function operationsParams({
  query: { bulk = [], ...query },
}: RawParams): Validated<OperationsAsked> {
  const page = pageParams({ query })
  const isBulk = bulk.length === 0 || (bulk.length === 1 && bulk[0] === 'true')
  if (page.ok && isBulk) return { ok: true, value: { ...page.value, bulk: bulk.length === 1 } }
  const others = page.ok ? [] : page.fields
  return { ok: false, fields: [...others, ...(isBulk ? [] : [{ field: 'bulk', rule: 'invalid' }])] }
}

function historyParams(raw: RawParams): Validated<OneRecord & OldestFirst> {
  const [record, page] = [oneRecordParams(raw), pageParams(raw)]
  if (!record.ok) return record
  return page.ok ? { ok: true, value: { ...record.value, ...page.value } } : page
}

export interface RecordsDeps {
  readonly logger: Logger
  readonly marks: ExportMarks
}

export function recordRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  { logger, marks }: RecordsDeps,
): void {
  const refused = (projectId: string, refusal: ListRefused): ProjectReply => {
    // nothing the person can put right: the project has a zone this server or its database does not know
    if (refusal.code === 'time_zone_unknown') logger.error('time zone not known', { projectId })
    return replyRefused(refusal)
  }
  const deps = { ...scoped, records: recordFunctions }
  const reads = createAtOnce(READS_AT_ONCE)
  cardRoutes(app, deps, reads)
  textRoutes(app, deps, reads)
  bindCheckRoute(app, deps, reads)
  proposalRoutes(app, deps, reads)
  exportRoutes(app, deps, { reads, marks, refused })
  projectRoute<RecordFunctions, undefined, undefined, OneRecord, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/:id',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: oneRecordParams,
    atOnce: reads,
    handler: async ({ records, grant, params }) => {
      const record = await records.one(grant, params.id)
      return record === null ? replyNotFound : replyOk({ ...record, stamp: await records.stamp() })
    },
  })
  projectRoute<RecordFunctions, undefined, undefined, OneRecord & OldestFirst, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/:id/history',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: historyParams,
    atOnce: reads,
    handler: async ({ records, grant, params: { id, ...page } }) => {
      const history = await records.history(grant, id, page)
      if (history === null) return replyNotFound
      if (history !== 'unknown_page') return replyOk({ ...history, stamp: await records.stamp() })
      const fields = [{ field: 'before', rule: 'invalid' }]
      return { ok: false, status: 400, code: 'validation_failed', details: { fields } }
    },
  })
  projectRoute<RecordFunctions, undefined, undefined, OperationsAsked>(app, deps, {
    method: 'get',
    path: '/operations',
    mode: 'read',
    // The types are in the operations; the engine asks for the right to read each of them.
    access: { kind: 'records', people: true },
    params: operationsParams,
    atOnce: reads,
    handler: async ({ records, scope: { projectStatus }, params }) => {
      const page = await records.operations(params)
      const isOpen = projectStatus === 'active'
      return replyOk({
        operations: page.operations.map(
          ({ startedAt, revertsId, canRevert, import: run, ...operation }) => ({
            ...operation,
            // nothing is written into a project that is put away
            import: run && (isOpen ? run : { ...run, canResume: false, canUndo: false }),
            ...{ at: startedAt.toISOString(), reverts: revertsId, canRevert: isOpen && canRevert },
          }),
        ),
        next: page.next,
      })
    },
  })
  projectRoute<RecordFunctions, ListInput, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/query',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateList,
    atOnce: reads,
    handler: async (work) => {
      const grants = grantsOf(work)
      if (grants === null) return replyForbidden
      const page = await work.records.list(grants, work.input)
      if (!page.ok) return refused(work.scope.projectId, page)
      const stamp = await work.records.stamp()
      return replyOk({ ...withSets(page.rows), hasMore: page.hasMore, stamp })
    },
  })
  projectRoute<RecordFunctions, CountInput, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/count',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateCount,
    atOnce: reads,
    handler: async (work) => {
      const grants = grantsOf(work)
      if (grants === null) return replyForbidden
      const counted = await work.records.count(grants, work.input)
      if (!counted.ok) return refused(work.scope.projectId, counted)
      return replyOk({ count: counted.count, stamp: await work.records.stamp() })
    },
  })
  projectRoute<RecordFunctions, OptionsInput, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/options',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateOptions,
    atOnce: reads,
    // Somebody else has signed in since: what they see is no answer to what the first person typed.
    beforeScope: ({ userId, input }) =>
      samePerson({ userId, input: 'resolve' in input || 'near' in input ? input : {} }),
    handler: async ({ records, grant, input }) => {
      if ('resolve' in input) {
        const texts = await records.resolve(grant, input)
        if (!texts.ok) return replyRefused(texts)
        return replyOk({ resolved: texts.resolved, stamp: await records.stamp() })
      }
      if ('near' in input) {
        const near = await records.near(grant, input)
        if (!near.ok) return replyRefused(near)
        const { same, meant, like, describe } = near
        const said = describe === undefined ? {} : { describe }
        return replyOk({ same, meant, like, ...said, stamp: await records.stamp() })
      }
      const found = await records.options(grant, input)
      if (!found.ok) return replyRefused(found)
      const { options, hasMore, describe } = found
      const stamp = await records.stamp()
      return replyOk({ options, hasMore, ...(describe === undefined ? {} : { describe }), stamp })
    },
  })
  projectRoute<RecordFunctions, SearchRequest>(app, deps, {
    method: 'post',
    path: '/record-search',
    mode: 'read',
    // A number does not say of which type it is: every one the person reads is looked through.
    access: { kind: 'records' },
    validate: validateSearch,
    atOnce: reads,
    handler: async ({ records, access, input }) => {
      const grants = readGrants(access)
      if (grants.length === 0) return replyForbidden
      const { rows, hasMore } = await records.search(grants, input)
      return replyOk({ rows, hasMore, stamp: await records.stamp() })
    },
  })
}
