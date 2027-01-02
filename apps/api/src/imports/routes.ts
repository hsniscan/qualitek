// Routes of the upload of a file (decision 0034). Each part of the work adds its own with its row in route-table.test.ts;
// a path that is not here is answered as any other that does not exist.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { Logger } from '../logger.ts'
import { createAtOnce, type AtOnce } from '../projects/at-once.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import type { ProjectRouteDeps } from '../projects/project-route.ts'
import type { ExportMarks } from '../records/export-marks.ts'
import { mappingRoutes } from './mapping-routes.ts'
import { runRoutes } from './run-routes.ts'
import { partyRoutes } from './party-routes.ts'
import { undoRoutes } from './undo-routes.ts'
import { COMPARES_AT_ONCE, compareRoute } from './compare.ts'
import { opensRoute } from './opens.ts'

export interface ImportRouteDeps {
  readonly logger: Logger
  /** The places of all requests that write many records. */
  readonly allBatches: ChangeSlots
  /** Of the files that were taken out of a table (decision 0035 §4). */
  readonly marks: ExportMarks
}
export type ImportRoute = (
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  deps: ImportRouteDeps & {
    /** The place of one person for what only asks about a file: the two are not worked on together. */
    readonly asksAtOnce: AtOnce
  },
) => void

const ROUTES: readonly ImportRoute[] = [
  compareRoute,
  opensRoute,
  mappingRoutes,
  runRoutes,
  partyRoutes,
  undoRoutes,
]

export const importRoutes = (
  app: Hono<AuthEnv>,
  scoped: ProjectRouteDeps,
  deps: ImportRouteDeps,
): void => {
  const asksAtOnce = createAtOnce(COMPARES_AT_ONCE)
  for (const add of ROUTES) add(app, scoped, { ...deps, asksAtOnce })
}
