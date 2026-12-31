// POST /records/:type/import/opens (decision 0034 §4): what a file names and is not there, before it is opened. Only
// reads; the records themselves are rows of the parts of the upload.
import { checkOpens, type OpensChecked, type OpensRequest } from '@qualitek/engine'
import { replyOk } from '../projects/project-reply.ts'
import { projectRoute, type RecordRouteDeps } from '../projects/project-route.ts'
import { typeParams } from '../records/record-params.ts'
import { readerOf, REFUSED } from './compare.ts'
import { validateOpens } from './opens-input.ts'
import type { ImportRoute } from './routes.ts'

interface OpensFunctions {
  readonly check: (type: string, request: OpensRequest) => Promise<OpensChecked>
}
const functions: RecordRouteDeps<OpensFunctions>['records'] = (tx, scope, rights) => ({
  check: (type, request) => checkOpens(tx, readerOf(scope, rights), type, request),
})

export const opensRoute: ImportRoute = (app, scoped, { asksAtOnce }) => {
  projectRoute<OpensFunctions, OpensRequest, undefined, { readonly type: string }>(
    app,
    { ...scoped, records: functions },
    {
      method: 'post',
      path: '/records/:type/import/opens',
      mode: 'read',
      // as a comparison: the right to import is asked of the same rights by checkOpens
      access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
      params: typeParams,
      validate: validateOpens,
      atOnce: asksAtOnce,
      handler: async ({ records, input, params }) => {
        const checked = await records.check(params.type, input)
        if (!checked.ok) return REFUSED[checked.code]
        return replyOk({ types: checked.types, opens: checked.opens })
      },
    },
  )
}
