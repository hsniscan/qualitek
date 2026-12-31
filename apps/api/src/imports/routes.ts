// Routes of the upload of a file (decision 0034). Each part of the work adds its own with its row in route-table.test.ts;
// a path that is not here is answered as any other that does not exist.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import type { ProjectRouteDeps } from '../projects/project-route.ts'
import { runRoutes } from './run-routes.ts'
import { undoRoutes } from './undo-routes.ts'
import { compareRoute } from './compare.ts'

export interface ImportRouteDeps {
  readonly logger: Logger
  /** The places of all requests that write many records. */
  readonly allBatches: ChangeSlots
}
export type ImportRoute = (
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  deps: ImportRouteDeps,
) => void

const ROUTES: readonly ImportRoute[] = [compareRoute, runRoutes, undoRoutes]

export const importRoutes: ImportRoute = (app, scoped, deps) => {
  for (const add of ROUTES) add(app, scoped, deps)
}
