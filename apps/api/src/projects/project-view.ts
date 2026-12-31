// The project as GET /api/projects/:projectId, the installation and its undoing answer it (decision
// 0011 §6, extended by 0012 §7). One statement reads everything, so the parts belong together; of
// the definition only project.packages is read, never the whole document.
import {
  PROJECT_STATUSES,
  sql,
  type ProjectScope,
  type ProjectStatus,
  type ScopedDb,
} from '@qualitek/db/query'
import type { PackageCatalog } from '../packages/catalog.ts'
import type { PeopleLevel } from '../people/views.ts'
import { menuOf, type Access, type Menu } from '@qualitek/engine'
import { permissionsOf } from './access/permissions.ts'
import { isAccountOwner } from './account-owner.ts'
import { INSTALL_LIMIT } from './install/install-sql.ts'
import { holdsOtherRows } from './install/table-classes.ts'
import { replyNotFound, replyOk, type ProjectReply } from './project-route.ts'
import type { MyAccount } from './project-store.ts'

export interface ViewedPackage {
  readonly id: string
  readonly version: string
  readonly label: unknown
}

export interface ProjectView {
  readonly id: string
  readonly accountId: string
  readonly accountName: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: ProjectStatus
  readonly setupPending: boolean
  readonly createdAt: string
  /** Of the demo project (decision 0026 §5): the page says so on every page, and does not open one that is half full. */
  readonly isDemo: boolean
  readonly demoReady: boolean
  readonly packages: readonly ViewedPackage[]
  /** How many more times packages can be installed; answered to everyone, installed or not. */
  readonly remainingInstalls: number
}

export interface ProjectState {
  readonly project: ProjectView
  /** The installation that wrote the project's current definition, or null. */
  readonly install: {
    readonly id: string
    readonly createdAt: string
    /** It was started with a company template, and not with packages (decision 0033): the page says which is undone. */
    readonly fromTemplate?: true
  } | null
}

/** A status outside the documented set is a broken database contract: 500, never passed on. */
function projectStatusOf(value: string): ProjectStatus {
  const found = PROJECT_STATUSES.find((s) => s === value)
  if (found === undefined) throw new Error('project row has an unknown status')
  return found
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The definition's project.packages as a list. The stored object's key order means nothing (jsonb
 * keeps its own), so the order is the catalog's; packages the catalog no longer has go last, by id.
 */
function packageList(stored: unknown, catalog: PackageCatalog): readonly ViewedPackage[] {
  if (stored === null || stored === undefined) return []
  if (!isRecord(stored)) throw new Error('the definition has malformed project.packages')
  const rank = (id: string): number => {
    const at = catalog.order.indexOf(id)
    return at === -1 ? catalog.order.length : at
  }
  return Object.entries(stored)
    .map(([id, value]) => {
      if (!isRecord(value) || typeof value['version'] !== 'string') {
        throw new Error('the definition has a malformed package entry')
      }
      return { id, version: value['version'], label: value['label'] }
    })
    .sort((a, b) => rank(a.id) - rank(b.id) || (a.id < b.id ? -1 : 1))
}

/** The project's current state, or null when its row is not visible (access changed meanwhile). */
export async function readProjectState(
  tx: ScopedDb,
  scope: ProjectScope,
  accountName: string,
  catalog: PackageCatalog,
): Promise<ProjectState | null> {
  // The installation that wrote the current definition: a patch without a base version.
  const install = sql`from definition_patch i
    where i.project_id = project.id and i.result_version_id = project.current_definition_id
      and i.base_version_id is null and i.status = 'applied'
    order by i.id limit 1`
  const row = await tx
    .selectFrom('project')
    .select([
      'id',
      'account_id',
      'name',
      'code',
      'timezone',
      'status',
      'current_definition_id',
      'created_at',
      'demo_sample',
      'demo_ready_at',
      sql`(select v.document -> 'project' -> 'packages' from definition_version v
        where v.project_id = project.id and v.id = project.current_definition_id)`.as('packages'),
      sql<number>`(select count(*)::int from definition_patch c
        where c.project_id = project.id and c.base_version_id is null
          and c.status = 'applied')`.as('installs'),
      sql<string | null>`(select i.id ${install})`.as('install_id'),
      sql<Date | null>`(select i.created_at ${install})`.as('install_created_at'),
      sql<boolean>`exists (select 1 from definition_version v
        where v.project_id = project.id and v.id = project.current_definition_id
          and v.source = 'template')`.as('from_template'),
    ])
    .where('id', '=', scope.projectId)
    .executeTakeFirst()
  if (row === undefined) return null
  return {
    project: {
      id: row.id,
      accountId: row.account_id,
      accountName,
      name: row.name,
      code: row.code,
      timezone: row.timezone,
      status: projectStatusOf(row.status),
      setupPending: row.current_definition_id === null,
      createdAt: row.created_at.toISOString(),
      isDemo: row.demo_sample !== null,
      demoReady: row.demo_ready_at !== null,
      packages: packageList(row.packages, catalog),
      remainingInstalls: Math.max(0, INSTALL_LIMIT - row.installs),
    },
    install:
      row.install_id === null || row.install_created_at === null
        ? null
        : {
            id: row.install_id,
            createdAt: row.install_created_at.toISOString(),
            ...(row.from_template ? { fromTemplate: true as const } : {}),
          },
  }
}

/**
 * Whether the undo button makes sense (decision 0012 §7). Stops at the first no: for someone who
 * does not own the account, an archived project, a project without an installation or one on its
 * last installation, no query runs at all. Only advice: the undo checks everything again under the
 * lock, and also refuses while other active members are in the project, which is not looked at here.
 */
async function canRevert(tx: ScopedDb, scope: ProjectScope, state: ProjectState): Promise<boolean> {
  if (!isAccountOwner(scope.accountRole) || state.project.status !== 'active') return false
  if (state.install === null || state.project.remainingInstalls === 0) return false
  return !(await holdsOtherRows(tx, scope.projectId))
}

/**
 * The menu of the person (decision 0017 §6), worked out by the engine from the same rights as the
 * permissions. Its lines of work stand in the order in which the project lists its packages.
 */
const projectMenu = (access: Access, { packages }: ProjectView): Menu =>
  menuOf(
    access,
    packages.map(({ id }) => id),
  )

/** What GET /api/projects/:projectId reads before the scope opens. */
export interface BeforeRead {
  readonly accounts: readonly MyAccount[]
  /** What the person may do with the project's people; null for nothing (decision 0013). */
  readonly peopleLevel: PeopleLevel | null
}

/** GET /api/projects/:projectId: the project through the scope, its account's name before it. */
export const readProject =
  (catalog: PackageCatalog) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    _input: undefined,
    { accounts, peopleLevel }: BeforeRead,
    { access }: { readonly access: Access | null },
  ): Promise<ProjectReply> => {
    const account = accounts.find((a) => a.id === scope.accountId)
    // Either is missing only when access changed between the two calls: answered as no access.
    if (account === undefined) return replyNotFound
    const state = await readProjectState(tx, scope, account.name, catalog)
    if (state === null) return replyNotFound
    const { project, install } = state
    return replyOk({
      project,
      access: {
        accountRole: scope.accountRole,
        isMember: scope.isMember,
        roleKeys: scope.roleKeys,
        peopleLevel,
        // Left out while the project has no definition: there is nothing yet to permit.
        ...(access === null ? {} : { permissions: permissionsOf(access) }),
      },
      // Left out with them; in an archived project it stays, as reading does.
      ...(access === null ? {} : { menu: projectMenu(access, project) }),
      install:
        install === null
          ? null
          : {
              ...install,
              remainingInstalls: project.remainingInstalls,
              canRevert: await canRevert(tx, scope, state),
            },
    })
  }
