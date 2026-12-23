// Installing packages into a project and undoing it (decision 0012 §7), registered with
// projectRoute like every route inside a project.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import { createAtOnce } from '../at-once.ts'
import { projectRoute, type ProjectRouteDeps } from '../project-route.ts'
import {
  beforeInstall,
  beforeRevert,
  type Entered,
  type EnteredInstall,
  type InstallDeps,
} from './before-scope.ts'
import { validateInstall, validateRevert, type InstallInput, type RevertInput } from './input.ts'
import { installHandler } from './install-handler.ts'
import { revertHandler } from './revert-handler.ts'

/** Installing and undoing it together: one person has one of them running, the next is refused at once. */
export const INSTALLS_AT_ONCE = 1

export function installRoutes(
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  deps: InstallDeps,
): void {
  const atOnce = createAtOnce(INSTALLS_AT_ONCE)
  projectRoute<InstallInput, EnteredInstall>(app, scoped, {
    atOnce,
    method: 'post',
    path: '/install',
    mode: 'write',
    access: { kind: 'account_owner' },
    validate: validateInstall(deps.packages.catalog),
    beforeScope: beforeInstall(deps),
    handler: installHandler(deps),
  })
  projectRoute<RevertInput, Entered>(app, scoped, {
    atOnce,
    method: 'post',
    path: '/install/revert',
    mode: 'write',
    access: { kind: 'account_owner' },
    validate: validateRevert,
    beforeScope: beforeRevert(deps),
    handler: revertHandler(deps),
  })
}
