// The tables of a project as this person has them (decision 0021 §4). The gate asks whether the
// table is in the person's menu and takes out what is closed to them; the answer adds the stamp and how
// the person has arranged it on their own screen (§2), which they save by the second route.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import { createAtOnce } from '../at-once.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type ProjectErrorReply,
  type ProjectRouteDeps,
  type Validated,
} from '../project-route.ts'
import type { RawParams } from '../route-params.ts'
import {
  comesTooLate,
  seenArrangement,
  storedForm,
  validateArrangement,
  type ArrangementInput,
} from './arrangement.ts'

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

/**
 * How many a person saves at the same time: a page sends one after the other, and two that write the
 * same row wait for each other with a connection each.
 */
const SAVED_AT_ONCE = 3

const PERSON_CHANGED: ProjectErrorReply = { ok: false, status: 409, code: 'person_changed' }

export function viewRoutes(app: Hono<AuthEnv>, scoped: ProjectRouteDeps): void {
  projectRoute<undefined, ViewParams>(app, scoped, {
    method: 'get',
    path: '/views/:viewId',
    mode: 'read',
    access: { kind: 'view', view: ({ params }) => params.viewId },
    params: viewParams,
    // `person`: another tab may have signed in as somebody else, and this page still says the one before
    handler: async ({ view, form, stamp, scope, own }) => {
      const arrangement = seenArrangement(await own.read(), view)
      return replyOk({ ...view, form, stamp, arrangement, person: scope.userId })
    },
  })
  // No record and nothing of the project: it writes no operation, asks for no place among the changes
  // and does not wait for the project (decision 0021 §2). An archived project takes it as well.
  projectRoute<ArrangementInput, ViewParams>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/arrangement',
    mode: 'write',
    access: { kind: 'view', view: ({ params }) => params.viewId },
    params: viewParams,
    validate: validateArrangement,
    atOnce: createAtOnce(SAVED_AT_ONCE),
    handler: async ({ input: { person, arrangement }, view, scope, own }) => {
      if (person !== scope.userId) return PERSON_CHANGED
      // Only one made on another arrangement than today's can be too late: the others are not read before.
      if (arrangement.layout !== view.layout && comesTooLate(arrangement, await own.read(), view))
        return replyOk({})
      return (await own.write(storedForm(arrangement))) ? replyOk({}) : replyNotFound
    },
  })
}
