// POST /records/:type/import/compare (decision 0034 §3): what the rows of a file are beside the records. Only reads.
import {
  compareRows,
  importingAccess,
  mayReplace,
  operationOfRun,
  type Compared,
  type CompareParts,
  type CompareRequest,
  type RecordWriter,
} from '@qualitek/engine'
import { replyForbidden, replyNotFound, replyOk } from '../projects/project-reply.ts'
import type { ProjectErrorReply } from '../projects/project-reply.ts'
import { projectRoute, type RecordRouteDeps } from '../projects/project-route.ts'
import type { ExportMarks } from '../records/export-marks.ts'
import { typeParams } from '../records/record-params.ts'
import { validateCompare } from './compare-input.ts'
import type { ImportRoute } from './routes.ts'

/** Of one person, with the question what may be opened. A chunk and an undoing are counted on their own (contract §2, rule 9). */
export const COMPARES_AT_ONCE = 1

/** What the other parts of the upload bring (contract §7, "Bağlantılar"). */
const PARTS: Omit<CompareParts, 'openMark'> = {
  importingAccess,
  operationOf: operationOfRun,
  mayReplace,
}

interface CompareFunctions {
  readonly compare: (type: string, request: CompareRequest) => Promise<Compared>
}
type Bound = Parameters<RecordRouteDeps<unknown>['records']>
/** Whoever asks, as the engine reads for them: a route that only reads has no lock of the project. */
export function readerOf(scope: Bound[1], { access, models }: Bound[2]): RecordWriter {
  const { accountId, projectId, userId, partyId, definitionVersionId } = scope
  // the rights were worked out from a definition, so there is one
  if (definitionVersionId === null) throw new Error('imports: no definition')
  const at = { accountId, projectId }
  return { access, models, at, userId, partyId, definitionVersionId }
}
const functionsWith =
  (marks: ExportMarks): RecordRouteDeps<CompareFunctions>['records'] =>
  (tx, scope, rights) => ({
    compare: (type, request) => {
      const at = { projectId: scope.projectId, type }
      const parts = { ...PARTS, openMark: (mark: string) => marks.open(at, mark) }
      return compareRows(tx, readerOf(scope, rights), { type, file: request }, parts)
    },
  })

const INVALID: ProjectErrorReply = { ok: false, status: 400, code: 'invalid_request' }
export const REFUSED = {
  not_found: replyNotFound,
  forbidden: replyForbidden,
  invalid_request: INVALID,
} as const

export const compareRoute: ImportRoute = (app, scoped, { asksAtOnce, marks }) => {
  projectRoute<CompareFunctions, CompareRequest, undefined, { readonly type: string }>(
    app,
    { ...scoped, records: functionsWith(marks) },
    {
      method: 'post',
      path: '/records/:type/import/compare',
      mode: 'read',
      // a route that only reads asks to read; the right to import is asked of the same rights by compareRows
      access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
      params: typeParams,
      validate: validateCompare,
      atOnce: asksAtOnce,
      handler: async ({ records, input, params }) => {
        const compared = await records.compare(params.type, input)
        return compared.ok ? replyOk({ rows: compared.rows }) : REFUSED[compared.code]
      },
    },
  )
}
