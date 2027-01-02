// Company accounts and projects (decision 0011 §6): the project list, account and project
// creation, reading one project, and what is registered from other files: deleting it and opening it
// again (trash-routes.ts), closing the account (account-close-routes.ts), the demo project (demo/), installing its packages (install/), its roles
// (roles/), saving it as a company template (templates/), its people (people/) and its records (records/). Every route needs a session.
import { Hono, type Context } from 'hono'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { DEMO_PLACE, demoRoutes } from '../demo/routes.ts'
import type { Sample } from '../demo/sample.ts'
import { fail, ok } from '../envelope.ts'
import { withFieldErrors } from '../field-errors.ts'
import type { Logger } from '../logger.ts'
import type { PackagesDeps } from '../packages/setup.ts'
import { fillCountRoute } from '../records/fill-routes.ts'
import { importRoutes } from '../imports/routes.ts'
import { exportMarks } from '../records/export-marks.ts'
import { recordRoutes } from '../records/routes.ts'
import { BATCH_SLOTS, recordWriteRoutes } from '../records/write-routes.ts'
import type { PeopleStore } from '../people/people-store.ts'
import { projectPeopleRoutes } from '../people/project-routes.ts'
import { readJsonObject } from '../request-body.ts'
import { createAccessReader } from './access/access-reader.ts'
import type { ProjectAccess } from './access/route-access.ts'
import { accountCloseRoutes } from './account-close-routes.ts'
import { createChangeSlots, type ChangeSlots } from './change-slots.ts'
import { parseId } from './ids.ts'
import { installRoutes } from './install/routes.ts'
import { canCreateProject, projectList } from './project-list.ts'
import type { ProjectStore, StoredAccount, StoredProject } from './project-store.ts'
import { projectRoute, type ScopeRunner } from './project-route.ts'
import { readProject, type BeforeRead } from './project-view.ts'
import type { RateLimiter } from '../packages/rate-limit.ts'
import { sendError } from './project-reply.ts'
import { createRoleLimiter, roleRoutes } from './roles/routes.ts'
import { createTableLimiter, tableRoutes } from './tables/routes.ts'
import {
  accountTemplateRoutes,
  createTemplateLimiter,
  projectTemplateRoutes,
} from './templates/routes.ts'
import { projectTrashRoutes } from './trash-routes.ts'
import { viewRoutes } from './views/routes.ts'
import { validateAccountCreate, validateProjectCreate, type FieldProblem } from './validation.ts'

export interface ProjectsDeps {
  readonly store: ProjectStore
  /** runInProjectScope on the application's Kysely instance. */
  readonly runScope: ScopeRunner
  /** What a demo project is filled with (decision 0026 §5); null: none can be opened. */
  readonly sample: Sample | null
  /** Where demo projects wait to be filled, one after the other; the application makes its own when left out. */
  readonly demoPlace?: ChangeSlots
  /** The places of whatever writes many records; the application makes its own when left out. */
  readonly batchPlaces?: ChangeSlots
  /** The requests one person may send to change roles; the application makes its own when left out. */
  readonly roleLimiter?: RateLimiter
  /** Of changes of the tables. */
  readonly tableLimiter?: RateLimiter
  /** Of saving a project as a company template. */
  readonly templateLimiter?: RateLimiter
}

interface RouteContext {
  /** APP_SECRET: the keys of the marks of an exported file are worked out from it. */
  readonly secret: string
  readonly sessions: AuthStore
  readonly appOrigin: string
  readonly packages: PackagesDeps
  readonly people: PeopleStore
  readonly changes: ChangeSlots
}

const createdAccount = (a: StoredAccount, hasSample: boolean): object => ({
  account: {
    id: a.id,
    name: a.name,
    status: a.status,
    role: 'owner',
    canCreateProject: canCreateProject('owner', a.status),
    canOpenDemo: canCreateProject('owner', a.status) && hasSample,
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
  const { store, sample } = deps
  const hasSample = sample !== null
  const { changes } = context
  const cookie = cookieSettings(context.appOrigin)
  const session = requireSession(context.sessions, cookie)

  app.get('/api/projects', session, async (c) => {
    const tokenHash = c.get('tokenHash')
    // Asked first: an account created in between is then in the list beside a stale "yes", which the
    // creation refuses, and never missing from the list beside a "no". One that is closed or opened
    // again in between may be in neither list, or beside a stale "no", until the list is read again.
    const canCreateAccount = await store.canCreateAccount(tokenHash)
    const accounts = await store.myAccounts(tokenHash)
    const projects = await store.myProjects(tokenHash)
    const deleted = await store.myDeletedProjects(tokenHash)
    const closed = await store.myClosedAccounts(tokenHash)
    const rights = { canCreateAccount, hasSample }
    return c.json(ok(projectList(accounts, projects, deleted, closed, rights)))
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
        return c.json(
          ok(createdAccount(result.account, hasSample)),
          result.outcome === 'created' ? 201 : 200,
        )
      case 'not_authenticated':
        return c.json(fail('not_authenticated'), 401)
      case 'conflict':
      case 'limit_reached':
        return c.json(fail(result.outcome), 409)
      case 'closed_full':
        return c.json(fail('closed_accounts_full'), 409)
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

  accountCloseRoutes(app, { store, changes, session, logger })
  projectTrashRoutes(app, { store, changes, session, logger })
  accountTemplateRoutes(app, { store, changes, session, logger })

  const reader = createAccessReader({ logger })
  const scoped = { sessions: context.sessions, cookie, runScope: deps.runScope, changes, reader }

  const allBatches = deps.batchPlaces ?? createChangeSlots(BATCH_SLOTS)
  const { runScope } = deps
  const fill = { store, runScope, reader, packages: context.packages, logger, allBatches }
  const place = deps.demoPlace ?? createChangeSlots(DEMO_PLACE)
  demoRoutes(app, { ...fill, session, changes, sample, place })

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
  const marks = exportMarks(context.secret)
  recordRoutes(app, scoped, { logger, marks })
  fillCountRoute(app, scoped)
  recordWriteRoutes(app, scoped, { logger, allBatches })
  importRoutes(app, scoped, { logger, allBatches, marks })
  roleRoutes(app, scoped, { limiter: deps.roleLimiter ?? createRoleLimiter(), logger })
  tableRoutes(app, scoped, { limiter: deps.tableLimiter ?? createTableLimiter(), logger })
  const templateLimiter = deps.templateLimiter ?? createTemplateLimiter()
  projectTemplateRoutes(app, scoped, { limiter: templateLimiter, logger })
  return app
}
