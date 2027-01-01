// The card of a record (decision 0032, part A): what it is made of, once for a type, and the records that point to
// one. The record itself is read as every single one is (routes.ts). All three answers say with which rights they were
// given; the page keeps none that differs from its table.
import { cardOf, type LinkedPage } from '@qualitek/engine'
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import { parseId } from '../projects/ids.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type ProjectErrorReply,
  type RecordRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import type { AtOnce } from '../projects/at-once.ts'
import type { RawParams } from '../projects/route-params.ts'
import type { RecordFunctions } from './record-functions.ts'
import { oneRecordParams, typeParams, type OneRecord, type OneType } from './record-params.ts'

interface OneLinked extends OneRecord {
  readonly page?: LinkedPage
}

/** One answer for whatever is wrong with where a page goes on: which part it was could tell what is there. */
const WRONG_PAGE = [{ field: 'after', rule: 'invalid' }]
const GROUP = /^([a-z][a-z0-9_]{0,63})\.([a-z][a-z0-9_]{0,63})$/

/** `?group=<type>.<field>&after=<id>`: both or none, each once. */
export function linkedParams(raw: RawParams): Validated<OneLinked> {
  const record = oneRecordParams(raw)
  if (!record.ok) return record
  const { group = [], after = [], ...more } = raw.query
  // a name nobody knows may be anything, so it is not repeated
  if (Object.keys(more).length > 0) return { ok: false, fields: [{ field: '?', rule: 'invalid' }] }
  if (group.length === 0 && after.length === 0) return record
  const [, type = '', field = ''] = GROUP.exec(group[0] ?? '') ?? []
  const id = parseId(after[0])
  if (group.length !== 1 || after.length !== 1 || type === '' || id === null)
    return { ok: false, fields: WRONG_PAGE }
  return { ok: true, value: { ...record.value, page: { type, field, after: id } } }
}

const unknownPage: ProjectErrorReply = {
  ...{ ok: false, status: 400, code: 'validation_failed' },
  details: { fields: WRONG_PAGE },
}

/** `reads`: the places of everything one person reads at the same time. */
export function cardRoutes(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordFunctions>,
  reads: AtOnce,
): void {
  projectRoute<RecordFunctions, undefined, undefined, OneType, 'read'>(app, deps, {
    method: 'get',
    path: '/cards/:type',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    atOnce: reads,
    // `person`: another tab may have signed in as somebody else, as in the answer of a table
    handler: async ({ records, access, scope: { userId, projectStatus }, params: { type } }) => {
      // as of a table (askView): nothing is written in an archived project, so no field says that it takes something
      const isActive = projectStatus === 'active'
      const models = deps.reader.models(access)
      const card = cardOf(access, type, isActive ? { models } : { doubts: models.doubts })
      if (card === null) return replyNotFound
      // what the gate asks of whoever arranges it for everybody (`roles`)
      const design = isActive && access.manageRoles ? { design: true as const } : {}
      return replyOk({ ...card, ...design, stamp: await records.stamp(), person: userId })
    },
  })
  projectRoute<RecordFunctions, undefined, undefined, OneLinked, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/:id/linked',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: linkedParams,
    atOnce: reads,
    handler: async ({ records, grant, params: { id, page } }) => {
      const groups = await records.linked(grant, id, page)
      if (groups === null) return replyNotFound
      if (groups === 'unknown_page') return unknownPage
      return replyOk({ groups, stamp: await records.stamp() })
    },
  })
}
