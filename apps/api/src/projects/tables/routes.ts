// Changing a table of the project for everybody (decision 0031): what the panel shows when it opens, of one
// column and of those that were taken away; adding a column, giving one another name, taking one away and
// bringing it back; the options of the list a column shows; the places of a link; a field in a group; the order of the columns and which of them start hidden; and taking the last change back. The same of
// the card of a type (decision 0032, 7c): what it is begun from, arranging it, taking that back. For whoever may change the
// roles; registered with projectRoute like every route inside a project.
import type { Hono } from 'hono'
import type { AuthEnv } from '../../auth/routes.ts'
import type { Logger } from '../../logger.ts'
import { createRateLimiter, type RateLimiter } from '../../packages/rate-limit.ts'
import type { RolesAccess } from '../access/route-access.ts'
import { createAtOnce } from '../at-once.ts'
import { projectRoute, type ProjectRouteDeps } from '../project-route.ts'
import { typeParams, type OneType } from '../../records/record-params.ts'
import { viewParams } from '../views/routes.ts'
import { archivedColumnsHandler, archiveHandler, restoreHandler } from './archive.ts'
import {
  beforeAdd,
  beforeAddMany,
  beforeArchive,
  beforeArchiveMany,
  beforeCardLayout,
  beforeCardRevert,
  beforeGroupField,
  beforeLayout,
  beforeOptions,
  beforePlaces,
  beforeReading,
  beforeRename,
  beforeRestore,
  beforeTableRevert,
  type Entered,
  type EnteredColumn,
  type EnteredColumns,
  type EnteredGroupField,
  type EnteredName,
  type EnteredReturn,
} from './before-scope.ts'
import { cardDesignHandler, cardLayoutHandler, cardRevertHandler } from './card-layout.ts'
import { groupFieldHandler } from './group-field.ts'
import { addHandler, designHandler, rememberOutdated, tableRevertHandler } from './handlers.ts'
import {
  cardDesignParams,
  columnParams,
  designParams,
  groupParams,
  validateAdd,
  validateAddMany,
  validateArchive,
  validateArchiveMany,
  validateCardLayout,
  validateLayout,
  validateOptions,
  validatePlaces,
  validateRename,
  validateRestore,
  validateTableRevert,
  type AddInput,
  type AddManyInput,
  type ArchiveInput,
  type ArchiveManyInput,
  type CardDesignParams,
  type CardLayoutInput,
  type ColumnParams,
  type DesignParams,
  type GroupParams,
  type LayoutInput,
  type OptionsInput,
  type PlacesInput,
  type RenameInput,
  type RestoreInput,
  type TableRevertInput,
} from './input.ts'
import { layoutHandler } from './layout.ts'
import { optionsHandler, rememberOptionUses } from './options.ts'
import { addManyHandler, archiveManyHandler, newColumnsHandler } from './many.ts'
import { placesHandler, rememberPlaces } from './places.ts'
import { columnHandler, renameHandler } from './rename.ts'

/**
 * Requests one person may send in an hour to the routes that write, those that only ask for the
 * effect among them: each works the change out, which keeps the main thread busy.
 */
export const TABLE_REQUEST_LIMIT = 60
/**
 * Of those, how many run at the same time, and what is asked about one column and about those that were
 * taken away among them, for both count the records: a page sends one, and two on a double click.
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
  const passesNoChange = rememberOutdated()
  const usesOf = rememberOptionUses()
  projectRoute<undefined, undefined, DesignParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/design',
    mode: 'read',
    access: { kind: 'roles' },
    params: designParams,
    beforeScope: beforeReading,
    handler: designHandler(scoped.reader, passesNoChange),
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
  projectRoute<undefined, undefined, DesignParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/new-columns',
    mode: 'read',
    access: { kind: 'roles' },
    params: designParams,
    atOnce,
    beforeScope: beforeReading,
    handler: newColumnsHandler(passesNoChange),
  })
  projectRoute<AddManyInput, EnteredColumns, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/many',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateAddMany,
    atOnce,
    beforeScope: beforeAddMany(deps),
    handler: addManyHandler(deps.logger),
  })
  projectRoute<ArchiveManyInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/archive-many',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateArchiveMany,
    atOnce,
    beforeScope: beforeArchiveMany(deps),
    handler: archiveManyHandler(deps.logger),
  })
  projectRoute<undefined, undefined, ColumnParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/columns/:field',
    mode: 'read',
    access: { kind: 'roles' },
    params: columnParams,
    atOnce,
    beforeScope: beforeReading,
    handler: columnHandler(deps.logger, usesOf, rememberPlaces()),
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
  projectRoute<ArchiveInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/archive',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateArchive,
    atOnce,
    beforeScope: beforeArchive(deps),
    handler: archiveHandler(deps.logger),
  })
  projectRoute<undefined, undefined, DesignParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/views/:viewId/archived-columns',
    mode: 'read',
    access: { kind: 'roles' },
    params: designParams,
    atOnce,
    beforeScope: beforeReading,
    handler: archivedColumnsHandler(),
  })
  projectRoute<RestoreInput, EnteredReturn, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/restore',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateRestore,
    atOnce,
    beforeScope: beforeRestore(deps),
    handler: restoreHandler(deps.logger),
  })
  projectRoute<OptionsInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/options',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateOptions,
    atOnce,
    beforeScope: beforeOptions(deps),
    handler: optionsHandler(deps.logger, usesOf),
  })
  projectRoute<PlacesInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/columns/places',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validatePlaces,
    atOnce,
    beforeScope: beforePlaces(deps),
    handler: placesHandler(deps.logger),
  })
  projectRoute<AddInput, EnteredGroupField, GroupParams, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/groups/:group/fields',
    mode: 'write',
    access: { kind: 'roles' },
    params: groupParams,
    validate: validateAdd,
    atOnce,
    beforeScope: beforeGroupField(deps),
    handler: groupFieldHandler(deps.logger),
  })
  projectRoute<LayoutInput, Entered, Table, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/views/:viewId/layout',
    mode: 'write',
    access: { kind: 'roles' },
    params: viewParams,
    validate: validateLayout,
    atOnce,
    beforeScope: beforeLayout(deps),
    handler: layoutHandler(deps.logger, scoped.reader),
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
  projectRoute<undefined, undefined, CardDesignParams, RolesAccess>(app, scoped, {
    method: 'get',
    path: '/cards/:type/design',
    mode: 'read',
    access: { kind: 'roles' },
    params: cardDesignParams,
    beforeScope: beforeReading,
    handler: cardDesignHandler(passesNoChange),
  })
  projectRoute<CardLayoutInput, Entered, OneType, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/cards/:type/layout',
    mode: 'write',
    access: { kind: 'roles' },
    params: typeParams,
    validate: validateCardLayout,
    atOnce,
    beforeScope: beforeCardLayout(deps),
    handler: cardLayoutHandler(deps.logger),
  })
  projectRoute<TableRevertInput, Entered, OneType, RolesAccess>(app, scoped, {
    method: 'post',
    path: '/cards/:type/layout/revert',
    mode: 'write',
    access: { kind: 'roles' },
    params: typeParams,
    validate: validateTableRevert,
    atOnce,
    beforeScope: beforeCardRevert(deps),
    handler: cardRevertHandler(deps.logger),
  })
}
