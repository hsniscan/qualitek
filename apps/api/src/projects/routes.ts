// Company accounts and projects (decision 0011 §6): the project list, account and project
// creation, reading one project, and what is registered from other files: deleting it and opening it
// again (trash-routes.ts), installing its packages (install/), its roles (roles/), its people (people/)
// and its records (records/). Every route needs a session.
import { Hono, type Context } from 'hono'
import type { AccountRole } from '@qualitek/db/query'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { fail, ok } from '../envelope.ts'
import { withFieldErrors } from '../field-errors.ts'
import type { Logger } from '../logger.ts'
import type { PackagesDeps } from '../packages/setup.ts'
import { fillCountRoute } from '../records/fill-routes.ts'
import { recordRoutes } from '../records/routes.ts'
import { recordWriteRoutes } from '../records/write-routes.ts'
import type { PeopleStore } from '../people/people-store.ts'
import { projectPeopleRoutes } from '../people/project-routes.ts'
import { readJsonObject } from '../request-body.ts'
import { createAccessReader } from './access/access-reader.ts'
import type { ProjectAccess } from './access/route-access.ts'
import { isAccountOwner } from './account-owner.ts'
import type { ChangeSlots } from './change-slots.ts'
import { parseId } from './ids.ts'
import { installRoutes } from './install/routes.ts'
import type {
  AccountStatus,
  MyAccount,
  MyDeletedProject,
  MyProject,
  ProjectStore,
  StoredAccount,
  StoredProject,
} from './project-store.ts'
import { projectRoute, type ScopeRunner } from './project-route.ts'
import { readProject, type BeforeRead } from './project-view.ts'
import type { RateLimiter } from '../packages/rate-limit.ts'
import { sendError } from './project-reply.ts'
import { createRoleLimiter, roleRoutes } from './roles/routes.ts'
import { createTableLimiter, tableRoutes } from './tables/routes.ts'
import { projectTrashRoutes } from './trash-routes.ts'
import { viewRoutes } from './views/routes.ts'
import { validateAccountCreate, validateProjectCreate, type FieldProblem } from './validation.ts'

export interface ProjectsDeps {
  readonly store: ProjectStore
  /** runInProjectScope on the application's Kysely instance. */
  readonly runScope: ScopeRunner
  /** The requests one person may send to change roles; the application makes its own when left out. */
  readonly roleLimiter?: RateLimiter
  /** Of changes of the tables. */
  readonly tableLimiter?: RateLimiter
}

interface RouteContext {
  readonly sessions: AuthStore
  readonly appOrigin: string
  readonly packages: PackagesDeps
  readonly people: PeopleStore
  readonly changes: ChangeSlots
}

const canCreateProject = (role: AccountRole | null, status: AccountStatus): boolean =>
  isAccountOwner(role) && status === 'active'

const projectListItem = (p: MyProject): object => ({
  id: p.id,
  name: p.name,
  code: p.code,
  timezone: p.timezone,
  status: p.status,
  setupPending: !p.hasDefinition,
  createdAt: p.createdAt.toISOString(),
})

const deletedItem = (p: MyDeletedProject): object => ({
  id: p.id,
  accountId: p.accountId,
  accountName: p.accountName,
  name: p.name,
  code: p.code,
  timezone: p.timezone,
  restoreUntil: p.restoreUntil.toISOString(),
  canRestore: p.canRestore,
})

/** Accounts in the database's order, each with its projects in the database's order. */
function projectList(
  accounts: readonly MyAccount[],
  projects: readonly MyProject[],
  deleted: readonly MyDeletedProject[],
  canCreateAccount: boolean,
): object {
  const byAccount = new Map<string, MyProject[]>(accounts.map((a) => [a.id, []]))
  // A project whose account is missing from the first answer (a change between the two calls)
  // is left out rather than shown without its account.
  // One deleted between the two calls is a deleted one.
  const gone = new Set(deleted.map(({ id }) => id))
  for (const project of projects) {
    if (!gone.has(project.id)) byAccount.get(project.accountId)?.push(project)
  }
  return {
    canCreateAccount,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      status: a.status,
      role: a.role,
      canCreateProject: canCreateProject(a.role, a.status),
      projects: (byAccount.get(a.id) ?? []).map(projectListItem),
    })),
    deletedProjects: deleted.map(deletedItem),
  }
}

const createdAccount = (a: StoredAccount): object => ({
  account: {
    id: a.id,
    name: a.name,
    status: a.status,
    role: 'owner',
    canCreateProject: canCreateProject('owner', a.status),
    projects: [],
  },
})

// A new project has no definition: installing its packages is a request of its own (decision 0012
// §2). A repeated creation finds the project as it is now, which may be installed.
const createdProject = (p: StoredProject, setupPending: boolean): object => ({
  project: {
    id: p.id,
    accountId: p.accountId,
    name: p.name,
    code: p.code,
    timezone: p.timezone,
    status: p.status,
    setupPending,
    createdAt: p.createdAt.toISOString(),
  },
})

const validationFailed = (c: Context, fields: readonly FieldProblem[]): Response =>
  c.json(fail('validation_failed', { fields }), 400)

const notFound = (c: Context): Response => c.json(fail('not_found'), 404)

const ID_INVALID: FieldProblem = { field: 'id', rule: 'invalid' }
// A name is never `invalid` (decision 0011 §6).
const NAME_INVALID: FieldProblem = { field: 'name', rule: 'invalid_characters' }
const ACCOUNT_ARGUMENTS: Readonly<Record<string, FieldProblem>> = {
  p_account_id: ID_INVALID,
  p_name: NAME_INVALID,
}
const PROJECT_ARGUMENTS: Readonly<Record<string, FieldProblem>> = {
  p_project_id: ID_INVALID,
  p_name: NAME_INVALID,
  p_code: { field: 'code', rule: 'invalid' },
  p_timezone: { field: 'timezone', rule: 'invalid' },
}

/** The routes of this file, mounted by createApp at '/'. */
export function projectRoutes(
  deps: ProjectsDeps,
  context: RouteContext,
  logger: Logger,
): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()
  const { store } = deps
  const { changes } = context
  const cookie = cookieSettings(context.appOrigin)
  const session = requireSession(context.sessions, cookie)

  app.get('/api/projects', session, async (c) => {
    const tokenHash = c.get('tokenHash')
    // Asked first: an account created in between is then in the list beside a stale "yes", which the
    // creation refuses, and never missing from the list beside a "no".
    const canCreateAccount = await store.canCreateAccount(tokenHash)
    const accounts = await store.myAccounts(tokenHash)
    const projects = await store.myProjects(tokenHash)
    const deleted = await store.myDeletedProjects(tokenHash)
    return c.json(ok(projectList(accounts, projects, deleted, canCreateAccount)))
  })

  app.post('/api/accounts', session, async (c) => {
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const input = validateAccountCreate(body)
    if (!input.ok) return validationFailed(c, input.fields)
    const userId = c.get('user').userId
    const called = await withFieldErrors(ACCOUNT_ARGUMENTS, () =>
      changes.run({ key: userId, person: userId }, () =>
        store.createAccount({ tokenHash: c.get('tokenHash'), ...input.value }),
      ),
    )
    if (!called.ok) return validationFailed(c, [called.problem])
    const result = called.value
    switch (result.outcome) {
      case 'created':
      case 'replayed':
        logger.info(`account ${result.outcome}`, { userId, accountId: result.account.id })
        return c.json(ok(createdAccount(result.account)), result.outcome === 'created' ? 201 : 200)
      case 'not_authenticated':
        return c.json(fail('not_authenticated'), 401)
      case 'conflict':
      case 'limit_reached':
        return c.json(fail(result.outcome), 409)
    }
  })

  app.post('/api/accounts/:accountId/projects', session, async (c) => {
    const accountId = parseId(c.req.param('accountId'))
    if (accountId === null) return notFound(c)
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const input = validateProjectCreate(body)
    if (!input.ok) return validationFailed(c, input.fields)
    const userId = c.get('user').userId
    const called = await withFieldErrors(PROJECT_ARGUMENTS, () =>
      changes.run({ key: accountId, person: userId }, () =>
        store.createProject({ tokenHash: c.get('tokenHash'), accountId, ...input.value }),
      ),
    )
    if (!called.ok) return validationFailed(c, [called.problem])
    const result = called.value
    switch (result.outcome) {
      case 'created':
        logger.info('project created', { userId, projectId: result.project.id })
        return c.json(ok(createdProject(result.project, true)), 201)
      case 'replayed': {
        const projects = await store.myProjects(c.get('tokenHash'))
        const current = projects.find((p) => p.id === result.project.id)
        // Missing only when access changed between the two calls: answered as no access.
        if (current === undefined) return notFound(c)
        logger.info('project replayed', { userId, projectId: result.project.id })
        return c.json(ok(createdProject(result.project, !current.hasDefinition)), 200)
      }
      case 'not_authenticated':
        return c.json(fail('not_authenticated'), 401)
      case 'forbidden':
        return c.json(fail('forbidden'), 403)
      case 'not_found':
        return notFound(c)
      case 'conflict':
      case 'limit_reached':
      case 'code_taken':
        return c.json(fail(result.outcome), 409)
      case 'trash_full': {
        const { outcome: code, retryAfterSeconds } = result
        return sendError(c, { ok: false, status: 409, code, retryAfterSeconds })
      }
    }
  })

  projectTrashRoutes(app, { store, changes, session, logger })

  const reader = createAccessReader({ logger })
  const scoped = { sessions: context.sessions, cookie, runScope: deps.runScope, changes, reader }

  projectRoute<undefined, BeforeRead, undefined, ProjectAccess>(app, scoped, {
    method: 'get',
    path: '',
    mode: 'read',
    access: { kind: 'project' },
    beforeScope: async ({ tokenHash, projectId }) => {
      const accounts = await store.myAccounts(tokenHash)
      const peopleLevel = await context.people.projectLevel(tokenHash, projectId)
      return { ok: true, value: { accounts, peopleLevel } }
    },
    handler: readProject(context.packages.catalog),
  })
  installRoutes(app, scoped, { store, packages: context.packages, logger })
  projectPeopleRoutes(app, scoped, { appOrigin: context.appOrigin, logger })
  viewRoutes(app, scoped)
  recordRoutes(app, scoped, { logger })
  fillCountRoute(app, scoped)
  recordWriteRoutes(app, scoped, { logger })
  roleRoutes(app, scoped, { limiter: deps.roleLimiter ?? createRoleLimiter(), logger })
  tableRoutes(app, scoped, { limiter: deps.tableLimiter ?? createTableLimiter(), logger })
  return app
}
