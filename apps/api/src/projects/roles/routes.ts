// The roles of a project (decision 0014 §15): reading them, changing one and taking the last change
// back. Registered with projectRoute like every route inside a project.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import type { Logger } from '../../logger.ts'
import { createRateLimiter, type RateLimiter } from '../../packages/rate-limit.ts'
import type { DefinitionAccess } from '../access/route-access.ts'
import { createAtOnce } from '../at-once.ts'
import { projectRoute, type ProjectRouteDeps } from '../project-route.ts'
import { beforeChange, beforeRevert, type Entered, type EnteredChange } from './before-scope.ts'
import { changeHandler, roleRevertHandler } from './handlers.ts'
import { validateChange, validateRoleRevert, type ChangeInput, type RevertInput } from './input.ts'
import { createOverviews } from './overviews.ts'
import { passTokenHash, rolesHandler } from './view.ts'

/**
 * Requests one person may send in an hour to the two routes that write, those that only ask for the
 * effect among them: each works the change out, which keeps the main thread busy.
 */
export const ROLE_REQUEST_LIMIT = 60

/**
 * Of those, how many run at the same time: a page sends one, and two on a double click. The whole hour
 * at once, each as large as it may be, would keep everybody else waiting for seconds.
 */
export const ROLE_REQUESTS_AT_ONCE = 3

export const createRoleLimiter = (): RateLimiter =>
  createRateLimiter({ now: () => performance.now(), limit: ROLE_REQUEST_LIMIT })

export interface RolesDeps {
  readonly limiter: RateLimiter
  readonly logger: Logger
}

export function roleRoutes(app: Hono<AuthEnv>, scoped: ProjectRouteDeps, deps: RolesDeps): void {
  projectRoute<undefined, { readonly tokenHash: Buffer }, undefined, DefinitionAccess>(
    app,
    scoped,
    {
      method: 'get',
      path: '/roles',
      mode: 'read',
      access: { kind: 'definition', level: 'view' },
      beforeScope: passTokenHash,
      handler: rolesHandler(createOverviews()),
    },
  )
  const atOnce = createAtOnce(ROLE_REQUESTS_AT_ONCE)
  projectRoute<ChangeInput, EnteredChange>(app, scoped, {
    method: 'post',
    path: '/roles/change',
    mode: 'write',
    access: { kind: 'roles' },
    validate: validateChange,
    atOnce,
    beforeScope: beforeChange(deps),
    handler: changeHandler(deps.logger),
  })
  projectRoute<RevertInput, Entered>(app, scoped, {
    method: 'post',
    path: '/roles/revert',
    mode: 'write',
    access: { kind: 'roles' },
    validate: validateRoleRevert,
    atOnce,
    beforeScope: beforeRevert(deps),
    handler: roleRevertHandler(deps.logger),
  })
}
