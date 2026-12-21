// Company accounts and projects (decision 0011 §6): the project list, account and project
// creation, and the first route inside a project. Every route needs a session.
import { Hono, type Context } from 'hono'
import {
  PROJECT_STATUSES,
  type ProjectScope,
  type ProjectStatus,
  type ScopedDb,
} from '@qualitek/db/query'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { invalidArgumentOf } from '../db-error.ts'
import { fail, ok } from '../envelope.ts'
import type { Logger } from '../logger.ts'
import { readJsonObject } from '../request-body.ts'
import { parseId } from './ids.ts'
import type {
  AccountStatus,
  MyAccount,
  MyProject,
  ProjectStore,
  StoredAccount,
  StoredProject,
} from './project-store.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type ProjectReply,
  type ScopeRunner,
} from './project-route.ts'
import { validateAccountCreate, validateProjectCreate, type FieldProblem } from './validation.ts'

export interface ProjectsDeps {
  readonly store: ProjectStore
  /** runInProjectScope on the application's Kysely instance. */
  readonly runScope: ScopeRunner
}

interface RouteContext {
  readonly sessions: AuthStore
  readonly appOrigin: string
}

const canCreateProject = (role: string | null, status: AccountStatus): boolean =>
  role === 'owner' && status === 'active'

const projectListItem = (p: MyProject): object => ({
  id: p.id,
  name: p.name,
  code: p.code,
  timezone: p.timezone,
  status: p.status,
  setupPending: !p.hasDefinition,
  createdAt: p.createdAt.toISOString(),
})

/** Accounts in the database's order, each with its projects in the database's order. */
function projectList(accounts: readonly MyAccount[], projects: readonly MyProject[]): object {
  const byAccount = new Map<string, MyProject[]>(accounts.map((a) => [a.id, []]))
  // A project whose account is missing from the first answer (a change between the two calls)
  // is left out rather than shown without its account.
  for (const project of projects) byAccount.get(project.accountId)?.push(project)
  return {
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      status: a.status,
      role: a.role,
      canCreateProject: canCreateProject(a.role, a.status),
      projects: (byAccount.get(a.id) ?? []).map(projectListItem),
    })),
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

// A project has no definition until its package is installed (3c); creation never adds one.
const createdProject = (p: StoredProject): object => ({
  project: {
    id: p.id,
    accountId: p.accountId,
    name: p.name,
    code: p.code,
    timezone: p.timezone,
    status: p.status,
    setupPending: true,
    createdAt: p.createdAt.toISOString(),
  },
})

const validationFailed = (c: Context, fields: readonly FieldProblem[]): Response =>
  c.json(fail('validation_failed', { fields }), 400)

const notFound = (c: Context): Response => c.json(fail('not_found'), 404)

/**
 * Runs a creation call; a QK010 naming an argument that maps to a body field becomes that field's
 * error (`invalid`; `invalid_characters` for a name, which is never `invalid`). Any other error is thrown on: an unmapped QK010 answers 400 invalid_request
 * in app.onError, as in 3a.
 */
async function withFieldErrors<T>(
  fields: Readonly<Record<string, FieldProblem>>,
  call: () => Promise<T>,
): Promise<
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: FieldProblem }
> {
  try {
    return { ok: true, value: await call() }
  } catch (error) {
    const argument = invalidArgumentOf(error)
    const problem = argument === undefined ? undefined : fields[argument]
    if (problem === undefined) throw error
    return { ok: false, problem }
  }
}

const ID_INVALID: FieldProblem = { field: 'id', rule: 'invalid' }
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

/** A status outside the documented set is a broken database contract: 500, never passed on. */
function projectStatusOf(value: string): ProjectStatus {
  const found = PROJECT_STATUSES.find((s) => s === value)
  if (found === undefined) throw new Error('project row has an unknown status')
  return found
}

/** GET /api/projects/:projectId: the project row through the scope, its account's name before. */
async function readProject(
  tx: ScopedDb,
  scope: ProjectScope,
  _input: undefined,
  accounts: readonly MyAccount[],
): Promise<ProjectReply> {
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
    ])
    .where('id', '=', scope.projectId)
    .executeTakeFirst()
  const account = accounts.find((a) => a.id === scope.accountId)
  // Either is missing only when access changed between the two calls: answered as no access.
  if (row === undefined || account === undefined) return replyNotFound
  return replyOk({
    project: {
      id: row.id,
      accountId: row.account_id,
      accountName: account.name,
      name: row.name,
      code: row.code,
      timezone: row.timezone,
      status: projectStatusOf(row.status),
      setupPending: row.current_definition_id === null,
      createdAt: row.created_at.toISOString(),
    },
    access: {
      accountRole: scope.accountRole,
      isMember: scope.isMember,
      roleKeys: scope.roleKeys,
    },
  })
}

/** The routes of this file, mounted by createApp at '/'. */
export function projectRoutes(
  deps: ProjectsDeps,
  context: RouteContext,
  logger: Logger,
): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()
  const { store } = deps
  const cookie = cookieSettings(context.appOrigin)
  const session = requireSession(context.sessions, cookie)

  app.get('/api/projects', session, async (c) => {
    const tokenHash = c.get('tokenHash')
    const accounts = await store.myAccounts(tokenHash)
    const projects = await store.myProjects(tokenHash)
    return c.json(ok(projectList(accounts, projects)))
  })

  app.post('/api/accounts', session, async (c) => {
    const body = await readJsonObject(c)
    if (body === null) return c.json(fail('invalid_request'), 400)
    const input = validateAccountCreate(body)
    if (!input.ok) return validationFailed(c, input.fields)
    const userId = c.get('user').userId
    const called = await withFieldErrors(ACCOUNT_ARGUMENTS, () =>
      store.createAccount({ tokenHash: c.get('tokenHash'), ...input.value }),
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
      store.createProject({ tokenHash: c.get('tokenHash'), accountId, ...input.value }),
    )
    if (!called.ok) return validationFailed(c, [called.problem])
    const result = called.value
    switch (result.outcome) {
      case 'created':
      case 'replayed':
        logger.info(`project ${result.outcome}`, { userId, projectId: result.project.id })
        return c.json(ok(createdProject(result.project)), result.outcome === 'created' ? 201 : 200)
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
    }
  })

  const scoped = { sessions: context.sessions, cookie, runScope: deps.runScope }

  projectRoute<undefined, readonly MyAccount[]>(app, scoped, {
    method: 'get',
    path: '',
    mode: 'read',
    beforeScope: async ({ tokenHash }) => ({ ok: true, value: await store.myAccounts(tokenHash) }),
    handler: readProject,
  })
  return app
}
