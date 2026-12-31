// The mappings of columns that are kept from one file to the next (decision 0034 §6). One of the other side is not found.
import {
  readMappings,
  recordWriter,
  saveMapping,
  type MappingRequest,
  type MappingSaved,
  type MappingsRead,
} from '@qualitek/engine'
import { createAtOnce } from '../projects/at-once.ts'
import {
  replyForbidden,
  replyNotFound,
  replyOk,
  type ProjectErrorReply,
} from '../projects/project-reply.ts'
import { projectRoute, type RecordRouteDeps } from '../projects/project-route.ts'
import { typeParams, type OneType } from '../records/record-params.ts'
import { samePerson } from '../records/same-person.ts'
import { mappingParams, validateMapping, type OneMapping } from './mapping-input.ts'
import type { ImportRoute } from './routes.ts'

/** Of one person: a list may be of fifty large documents. */
export const MAPPINGS_AT_ONCE = 2

interface MappingFunctions {
  readonly read: (type: string) => Promise<MappingsRead>
  readonly save: (of: OneMapping, asked: MappingRequest) => Promise<MappingSaved>
}
const functions: RecordRouteDeps<MappingFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => ({
  read: (type) => {
    const { accountId, projectId, userId, partyId, definitionVersionId } = scope
    // the rights were worked out from a definition, so there is one
    if (definitionVersionId === null) throw new Error('imports: no definition')
    const at = { accountId, projectId }
    return readMappings(tx, { access, models, at, userId, partyId, definitionVersionId }, type)
  },
  save: ({ type, mappingId: id }, asked) =>
    saveMapping(tx, recordWriter(scope, { access, models }), { type, id }, asked),
})

const conflict = (code: string): ProjectErrorReply => ({ ok: false, status: 409, code })
const REFUSED: Readonly<Record<Exclude<MappingSaved['outcome'], 'saved'>, ProjectErrorReply>> = {
  person_changed: conflict('person_changed'),
  forbidden: replyForbidden,
  not_found: replyNotFound,
  version_conflict: conflict('version_conflict'),
  too_large: { ok: false, status: 413, code: 'payload_too_large' },
}

export const mappingRoutes: ImportRoute = (app, scoped) => {
  const deps = { ...scoped, records: functions }
  projectRoute<MappingFunctions, undefined, undefined, OneType>(app, deps, {
    method: 'get',
    path: '/records/:type/import/mappings',
    mode: 'read',
    // as of a comparison: a route that only reads asks to read, and the engine for the right to import
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    atOnce: createAtOnce(MAPPINGS_AT_ONCE),
    handler: async ({ records, params: { type } }) => {
      const read = await records.read(type)
      return read.ok ? replyOk({ mappings: read.mappings }) : replyForbidden
    },
  })
  projectRoute<MappingFunctions, MappingRequest, undefined, OneMapping, 'import'>(app, deps, {
    method: 'put',
    path: '/records/:type/import/mappings/:mappingId',
    mode: 'write',
    access: { kind: 'record', action: 'import', type: ({ params }) => params.type },
    params: mappingParams,
    validate: validateMapping,
    atOnce: createAtOnce(MAPPINGS_AT_ONCE),
    beforeScope: samePerson,
    handler: async ({ records, input, params }) => {
      const saved = await records.save(params, input)
      return saved.outcome === 'saved' ? replyOk(saved.mapping) : REFUSED[saved.outcome]
    },
  })
}
