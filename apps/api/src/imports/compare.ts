// POST /records/:type/import/compare (decision 0034 §3): what the rows of a file are beside the records. Only reads.
import {
  compareRows,
  type Compared,
  type CompareParts,
  type CompareRequest,
} from '@qualitek/engine'
import { createAtOnce } from '../projects/at-once.ts'
import { replyForbidden, replyNotFound, replyOk } from '../projects/project-reply.ts'
import type { ProjectErrorReply } from '../projects/project-reply.ts'
import { projectRoute, type RecordRouteDeps } from '../projects/project-route.ts'
import { typeParams } from '../records/record-params.ts'
import { validateCompare } from './compare-input.ts'
import type { ImportRoute } from './routes.ts'

/** Of one person. A chunk and an undoing are counted on their own (contract §2, rule 9). */
export const COMPARES_AT_ONCE = 1

/** What the other parts of the upload bring; each is put in when both are there (contract §7, "Bağlantılar"). */
const PARTS: CompareParts = {
  // 8-1b: access/import-rights.ts. Before this is on the main branch the rights are not narrowed to one permit.
  importingAccess: (access) => access,
  // 8-1f: access/replace.ts
  mayReplace: () => true,
  // 8-1b: import_run. Until then no upload was ever begun.
  operationOf: () => Promise.resolve(undefined),
}

interface CompareFunctions {
  readonly compare: (type: string, request: CompareRequest) => Promise<Compared>
}
const functions: RecordRouteDeps<CompareFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => ({
  compare: (type, request) => {
    const { accountId, projectId, userId, partyId, definitionVersionId } = scope
    // the rights were worked out from a definition, so there is one
    if (definitionVersionId === null) throw new Error('imports: no definition')
    const at = { accountId, projectId }
    const reader = { access, models, at, userId, partyId, definitionVersionId }
    return compareRows(tx, reader, { type, file: request }, PARTS)
  },
})

const INVALID: ProjectErrorReply = { ok: false, status: 400, code: 'invalid_request' }
const REFUSED = {
  not_found: replyNotFound,
  forbidden: replyForbidden,
  invalid_request: INVALID,
} as const

export const compareRoute: ImportRoute = (app, scoped) => {
  projectRoute<CompareFunctions, CompareRequest, undefined, { readonly type: string }>(
    app,
    { ...scoped, records: functions },
    {
      method: 'post',
      path: '/records/:type/import/compare',
      mode: 'read',
      // a route that only reads asks to read; the right to import is asked of the same rights by compareRows
      access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
      params: typeParams,
      validate: validateCompare,
      atOnce: createAtOnce(COMPARES_AT_ONCE),
      handler: async ({ records, input, params }) => {
        const compared = await records.compare(params.type, input)
        return compared.ok ? replyOk({ rows: compared.rows }) : REFUSED[compared.code]
      },
    },
  )
}
