// Changing a table of the project for everybody (decision 0031): what the panel shows when it opens and
// of one column, adding a column, giving one another name, and taking the last change back. For whoever may change the roles; registered with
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
  beforeReading,
  beforeRename,
  beforeTableRevert,
  type Entered,
  type EnteredColumn,
  type EnteredName,
} from './before-scope.ts'
import { addHandler, designHandler, tableRevertHandler } from './handlers.ts'
import {
  columnParams,
  designParams,
  validateAdd,
  validateRename,
  validateTableRevert,
  type AddInput,
  type ColumnParams,
  type DesignParams,
  type RenameInput,
  type TableRevertInput,
} from './input.ts'
import { columnHandler, renameHandler } from './rename.ts'

/**
 * Requests one person may send in an hour to the routes that write, those that only ask for the
 * effect among them: each works the change out, which keeps the main thread busy.
 */
export const TABLE_REQUEST_LIMIT = 60
/**
 * Of those, how many run at the same time, and what is asked about one column among them, for it counts
 * the records: a page sends one, and two on a double click.
 */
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
    beforeScope: beforeReading,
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
  projectRoute<undefined, undefined, ColumnParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/columns/:field',
    mode: 'read',
    access: { kind: 'roles' },
    params: columnParams,
    atOnce,
    beforeScope: beforeReading,
    handler: columnHandler,
  })
  projectRoute<RenameInput, EnteredName, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/rename',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateRename,
    atOnce,
    beforeScope: beforeRename(deps),
    handler: renameHandler(deps.logger),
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
