// The tables of a project as this person has them (decision 0021 §4). The gate asks whether the
// table is in the person's menu and takes out what is closed to them; the answer adds the stamp.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import { projectRoute, replyOk, type ProjectRouteDeps, type Validated } from '../project-route.ts'
import type { RawParams } from '../route-params.ts'

interface ViewParams {
  readonly viewId: string
}

/** As the schema writes an id. What no definition can hold is no question about this one. */
const ID = /^[a-z][a-z0-9_]{0,63}$/

export function viewParams({ path }: RawParams): Validated<ViewParams> {
  const viewId = path['viewId'] ?? ''
  if (!ID.test(viewId)) return { ok: false, fields: [{ field: 'viewId', rule: 'invalid' }] }
  return { ok: true, value: { viewId } }
}

export function viewRoutes(app: Hono<AuthEnv>, scoped: ProjectRouteDeps): void {
  projectRoute<ViewParams>(app, scoped, {
    method: 'get',
    path: '/views/:viewId',
    mode: 'read',
    access: { kind: 'view', view: ({ params }) => params.viewId },
    params: viewParams,
    // `person`: another tab may have signed in as somebody else, and this page still says the one before
    handler: ({ view, form, stamp, scope }) =>
      Promise.resolve(replyOk({ ...view, form, stamp, person: scope.userId })),
  })
}
