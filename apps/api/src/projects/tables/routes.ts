// Changing a table of the project for everybody (decision 0031): what the panel shows when it opens,
// adding a column and taking the last one back. For whoever may change the roles; registered with
// projectRoute like every route inside a project.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import type { Logger } from '../../logger.ts'
import { createRateLimiter, type RateLimiter } from '../../packages/rate-limit.ts'
import type { RolesAccess } from '../access/route-access.ts'
import { createAtOnce } from '../at-once.ts'
import { projectRoute, type ProjectRouteDeps } from '../project-route.ts'
import { viewParams } from '../views/routes.ts'
import {
  beforeAdd,
  beforeDesign,
  beforeTableRevert,
  type Entered,
  type EnteredColumn,
} from './before-scope.ts'
import { addHandler, designHandler, tableRevertHandler } from './handlers.ts'
import {
  designParams,
  validateAdd,
  validateTableRevert,
  type AddInput,
  type DesignParams,
  type TableRevertInput,
} from './input.ts'

/**
 * Requests one person may send in an hour to the two routes that write, those that only ask for the
 * effect among them: each works the change out, which keeps the main thread busy.
 */
export const TABLE_REQUEST_LIMIT = 60
/** Of those, how many run at the same time: a page sends one, and two on a double click. */
export const TABLE_REQUESTS_AT_ONCE = 3

export const createTableLimiter = (): RateLimiter =>
  createRateLimiter({ now: () => performance.now(), limit: TABLE_REQUEST_LIMIT })

export interface TablesDeps {
  readonly limiter: RateLimiter
  readonly logger: Logger
}
interface Table {
  readonly viewId: string
}

export function tableRoutes(app: Hono<AuthEnv>, scoped: ProjectRouteDeps, deps: TablesDeps): void {
  projectRoute<undefined, undefined, DesignParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/design',
    mode: 'read',
    access: { kind: 'roles' },
    params: designParams,
    beforeScope: beforeDesign,
    handler: designHandler(),
  })
  const atOnce = createAtOnce(TABLE_REQUESTS_AT_ONCE)
  projectRoute<AddInput, EnteredColumn, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateAdd,
    atOnce,
    beforeScope: beforeAdd(deps),
    handler: addHandler(deps.logger),
  })
  projectRoute<TableRevertInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/revert',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateTableRevert,
    atOnce,
    beforeScope: beforeTableRevert(deps),
    handler: tableRevertHandler(deps.logger),
  })
}
