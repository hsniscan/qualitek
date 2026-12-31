// The texts of a type that do not fit their fields, group by group (decision 0034, contract §6). Only reads; what is
// closed to the person the engine leaves out.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { AtOnce } from '../projects/at-once.ts'
import { projectRoute, replyOk, type RecordRouteDeps } from '../projects/project-route.ts'
import type { RecordFunctions } from './record-functions.ts'
import { typeParams, type OneType } from './record-params.ts'

/** Before the single record in routes.ts: `texts` would be taken for its id. */
export function textRoutes(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<RecordFunctions>,
  reads: AtOnce,
): void {
  projectRoute<RecordFunctions, undefined, undefined, OneType, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/texts',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    atOnce: reads,
    handler: async ({ records, grant }) =>
      replyOk({ ...(await records.texts(grant)), stamp: await records.stamp() }),
  })
}
