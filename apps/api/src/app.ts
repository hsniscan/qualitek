import { ProjectBusyError } from '@qualitek/db/query'
import { Hono, type Context } from 'hono'
import { compress } from 'hono/compress'
import { authRoutes, type AuthDeps } from './auth/routes.ts'
import { ServiceBusyError } from './auth/password.ts'
import { cookieSettings } from './auth/session-token.ts'
import {
  connectionFailureOf,
  isOutOfRoom,
  dbErrorContext,
  INVALID_ARGUMENT,
  QUERY_CANCELED,
  sqlstateOf,
} from './db-error.ts'
import { fail, ok } from './envelope.ts'
import { apiBodyLimit, originAndTypeGuard, securityHeaders } from './guards.ts'
import { checkHealth, type HealthDeps } from './health.ts'
import { packageRoutes } from './packages/routes.ts'
import type { PackagesDeps } from './packages/setup.ts'
import { accountPeopleRoutes } from './people/account-routes.ts'
import { invitationRoutes } from './people/invitation-routes.ts'
import type { PeopleStore } from './people/people-store.ts'
import { DatabaseContractError } from './people/rows.ts'
import { ChangesBusyError, createChangeSlots, type ChangeSlots } from './projects/change-slots.ts'
import { projectRoutes, type ProjectsDeps } from './projects/routes.ts'
import { BodyTooLargeError } from './request-body.ts'
import { routeOf } from './route-label.ts'

export type { AuthDeps } from './auth/routes.ts'
export type { PackagesDeps } from './packages/setup.ts'
export type { ProjectsDeps } from './projects/routes.ts'

export interface AppDeps extends HealthDeps {
  readonly auth: AuthDeps
  readonly projects: ProjectsDeps
  /** The people of accounts and projects, and invitations (decision 0013). */
  readonly people: PeopleStore
  /** The package catalog, its cache and the install limit, built once at startup. */
  readonly packages: PackagesDeps
  /** What changes may take of the connection pool; as decided (decision 0018 §3) unless given. */
  readonly changes?: ChangeSlots
}

const API_PREFIX = '/api/'

/** A page of a table: a hundred rows of ninety fields are some 300 KB, and a tenth of it compressed (decision 0021 §3). */
const RECORD_PAGES = '/api/projects/:projectId/records/:type/query'

const SAFE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

function serviceBusy(c: Context): Response {
  c.header('Retry-After', '1')
  return c.json(fail('service_busy'), 503)
}

/**
 * The API. No request-logging middleware (decision 0010 §9): the logger never sees a request,
 * its body, headers or cookies; only the route pattern, status, error code and user id are
 * written (never the raw path or query, which the client chooses).
 */
export function createApp(deps: AppDeps): Hono {
  const { logger, changes = createChangeSlots() } = deps
  const app = new Hono()

  // Every response, 404s and paths outside /api included; no-store on every /api response.
  app.use(
    '*',
    securityHeaders((path) => path.startsWith(API_PREFIX)),
  )
  app.use('/api/*', originAndTypeGuard(deps.auth.appOrigin, logger))
  app.use('/api/*', apiBodyLimit())
  app.use(RECORD_PAGES, compress())

  app.get('/api/health', async (c) => c.json(ok(await checkHealth(deps))))
  app.route('/api/auth', authRoutes(deps.auth, logger))
  const context = { sessions: deps.auth.store, appOrigin: deps.auth.appOrigin }
  const peopleDeps = {
    people: deps.people,
    changes,
    sessions: deps.auth.store,
    cookie: cookieSettings(deps.auth.appOrigin),
    logger,
  }
  app.route('/api/invitations', invitationRoutes({ ...peopleDeps, address: deps.auth }))
  app.route('/', accountPeopleRoutes({ ...peopleDeps, projects: deps.projects.store }))
  app.route('/', packageRoutes(deps.packages.catalog, context))
  // Routes under /api/projects/:projectId only through projectRoute (projects/project-route.ts).
  app.route(
    '/',
    projectRoutes(
      deps.projects,
      {
        ...context,
        ...{ packages: deps.packages, people: deps.people, changes, secret: deps.auth.secret },
      },
      logger,
    ),
  )

  app.notFound((c) => c.json(fail('not_found'), 404))

  app.onError((error, c) => {
    if (error instanceof BodyTooLargeError) return c.json(fail('payload_too_large'), 413)
    const route = routeOf(c)
    if (error instanceof ServiceBusyError) {
      logger.warn('password hashing busy', { route, status: 503 })
      return serviceBusy(c)
    }
    if (error instanceof ProjectBusyError || error instanceof ChangesBusyError) {
      const what = error instanceof ProjectBusyError ? 'project busy' : 'changes busy'
      logger.warn(what, { route, status: 503 })
      return serviceBusy(c)
    }
    const unreachable = connectionFailureOf(error)
    if (unreachable !== undefined) {
      const context = { route, ...dbErrorContext(unreachable), status: 503 }
      if (isOutOfRoom(unreachable)) logger.error('database out of disk or memory', context)
      else logger.warn('database unreachable', context)
      return serviceBusy(c)
    }
    // Only the error class: a database message or detail can quote parameter values, and a
    // parse error can quote the request body.
    const context = { route, ...dbErrorContext(error) }
    const sqlstate = sqlstateOf(error)
    if (sqlstate === INVALID_ARGUMENT) {
      logger.warn('database rejected an argument', { ...context, status: 400 })
      // Should not happen after validation; the request is refused without guessing a field.
      return c.json(fail('invalid_request'), 400)
    }
    if (sqlstate === QUERY_CANCELED) {
      logger.warn('database statement timed out', { ...context, status: 503 })
      return serviceBusy(c)
    }
    const name = SAFE_NAME.test(error.name) ? error.name : 'Error'
    // Which function broke its contract, and where: a page reads several, so the route is not enough.
    const broken =
      error instanceof DatabaseContractError ? { function: error.fn, returned: error.what } : {}
    logger.error('unhandled request error', { ...context, error: name, ...broken, status: 500 })
    return c.json(fail('internal_error'), 500)
  })

  return app
}
