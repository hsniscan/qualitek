// Routes inside a project (decision 0011 §4). Every route under /api/projects/:projectId is
// registered with projectRoute, which does, in this order: the session (requireSession), the path
// id (404 without touching the database), the body (read and validated for write routes), an
// optional call before the scope (beforeScope), and only then the handler inside
// runInProjectScope. A handler receives the scoped transaction, the scope, the validated input and
// what beforeScope returned: never the context, the pool or the unscoped Kysely instance. The
// scope is not a middleware: Hono catches a handler's error inside, and a middleware would then
// commit.
// beforeScope makes only session-filtered store calls, in-memory counter checks and pure
// computation on data already in memory (decision 0012 §3a). It writes nothing to the database and
// runs no SQL on the project's data; the project id it receives is only well formed, access to it
// is not checked yet. It may end the request with an error reply, and then the scope never opens;
// it can never answer success. An access check made here only saves work: the one that counts is
// made inside the scope. An error it throws is answered by app.onError (500, 503 when the database
// is unreachable or times out, 400 for a refused argument) and opens no scope in any of these
// cases. It never changes ctx or anything in it: the handler receives the same input object.
// The transaction commits only when the handler returns a success reply. An error reply rolls
// everything the handler wrote back and is still sent to the client; a thrown error rolls back
// too and answers 500.
import type { Context, Hono } from 'hono'
import type { ClientErrorStatusCode, ServerErrorStatusCode } from 'hono/utils/http-status'
import type { ProjectScope, ScopeMode, ScopeRequest, ScopedDb } from '@qualitek/db/query'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import type { CookieSettings } from '../auth/session-token.ts'
import { fail, ok } from '../envelope.ts'
import { readJsonObject } from '../request-body.ts'
import { parseId } from './ids.ts'

/** runInProjectScope bound to the application's Kysely instance (or a fake in unit tests). */
export type ScopeRunner = <T>(
  request: ScopeRequest,
  fn: (tx: ScopedDb, scope: ProjectScope) => Promise<T>,
) => Promise<{ readonly value: T } | null>

/** What a project handler answers: data with a success status, or an error code. */
export type ProjectReply =
  | {
      readonly ok: true
      readonly status: 200 | 201
      readonly data: unknown
      /**
       * Called once, after the transaction has committed and before the answer is sent; for the log
       * line that says the work is done. A handler that logged it itself could report work whose
       * commit then failed.
       */
      readonly committed?: () => void
    }
  | {
      readonly ok: false
      readonly status: ClientErrorStatusCode | ServerErrorStatusCode
      readonly code: string
      readonly details?: Readonly<Record<string, unknown>>
      /**
       * Sent as the Retry-After header and as `details.retryAfterSeconds`, the same whole number of
       * seconds in both: rounded up, at least 1.
       */
      readonly retryAfterSeconds?: number
    }

export const replyOk = (
  data: unknown,
  status: 200 | 201 = 200,
  committed?: () => void,
): ProjectReply => ({
  ok: true,
  status,
  data,
  ...(committed === undefined ? {} : { committed }),
})

/** An error answer: the only kind of reply that may skip the scope or roll it back. */
export type ProjectErrorReply = ProjectReply & { readonly ok: false }

/** Answered the same way as a project the session may not enter. */
export const replyNotFound: ProjectErrorReply = { ok: false, status: 404, code: 'not_found' }

export type Validated<I> =
  | { readonly ok: true; readonly value: I }
  | { readonly ok: false; readonly fields: readonly unknown[] }

/**
 * Runs before the scope, outside any transaction, for what cannot or should not be done inside it
 * (the application role cannot read `account`; heavy work must not hold a connection). `input` is
 * the validated body (undefined without `validate`). `ok: true` opens the scope and hands `value`
 * to the handler; `ok: false` sends the error reply as it is and the scope never opens. See the
 * file comment for what may be called here.
 */
export type BeforeScope<I, B> = (ctx: {
  readonly tokenHash: Buffer
  readonly userId: string
  readonly projectId: string
  readonly input: I
}) => Promise<
  | { readonly ok: true; readonly value: B }
  | { readonly ok: false; readonly reply: ProjectErrorReply }
>

export type ProjectMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

export interface ProjectRouteSpec<I, B> {
  readonly method: ProjectMethod
  /** The path below /api/projects/:projectId: '' or starting with '/'. */
  readonly path: string
  readonly mode: ScopeMode
  /** Required for every method but get: validates the JSON body before the scope opens. */
  readonly validate?: (body: Record<string, unknown>) => Validated<I>
  readonly beforeScope?: BeforeScope<I, B>
  readonly handler: (
    tx: ScopedDb,
    scope: ProjectScope,
    input: I,
    before: B,
  ) => Promise<ProjectReply>
}

export interface ProjectRouteDeps {
  /** Resolves the session (requireSession). */
  readonly sessions: AuthStore
  readonly cookie: CookieSettings
  readonly runScope: ScopeRunner
}

export const PROJECT_ROUTE_PREFIX = '/api/projects/:projectId'

/** Every function projectRoute registered; the route-table test checks against it. */
const registered = new WeakSet<object>()

/** Whether a route handler was registered by projectRoute. */
export const isProjectRouteHandler = (handler: unknown): boolean =>
  typeof handler === 'function' && registered.has(handler)

const METHODS: Readonly<Record<ProjectMethod, string>> = {
  get: 'GET',
  post: 'POST',
  put: 'PUT',
  patch: 'PATCH',
  delete: 'DELETE',
}

/**
 * Carries an error reply out of the scope callback: runInProjectScope rolls back only when its
 * callback throws. Private to this file, so only projectRoute's own throw is caught as a reply.
 */
class RollbackReply extends Error {
  override readonly name = 'RollbackReply'
  readonly reply: ProjectErrorReply
  constructor(reply: ProjectErrorReply) {
    super('project handler answered an error; transaction rolled back')
    this.reply = reply
  }
}

/**
 * Fail closed: only an ok that is exactly true counts as success. A truthy value that is not (a
 * cast, untyped data) must neither open the scope nor commit what the handler wrote.
 */
const isOk = <T extends { readonly ok: unknown }>(
  reply: T,
): reply is Extract<T, { readonly ok: true }> => reply.ok === true

/** The handler's reply; an error reply is thrown so the transaction rolls back. */
async function committedOnlyOnSuccess(run: () => Promise<ProjectReply>): Promise<ProjectReply> {
  const reply = await run()
  if (!isOk(reply)) throw new RollbackReply(reply)
  return reply
}

/** Runs the scope; an error reply comes back after its rollback, any other error propagates. */
async function replyOf(
  runScope: ScopeRunner,
  request: ScopeRequest,
  fn: (tx: ScopedDb, scope: ProjectScope) => Promise<ProjectReply>,
): Promise<ProjectReply> {
  try {
    const result = await runScope(request, (tx, scope) =>
      committedOnlyOnSuccess(() => fn(tx, scope)),
    )
    return result?.value ?? replyNotFound
  } catch (error) {
    if (error instanceof RollbackReply) return error.reply
    throw error
  }
}

/**
 * Sends an error reply, whether it came from beforeScope or from the handler; also what the account
 * and invitation routes answer with, which have no project scope (people/).
 */
export function sendError(c: Context<AuthEnv>, reply: ProjectErrorReply): Response {
  if (reply.retryAfterSeconds === undefined) {
    return c.json(fail(reply.code, reply.details), reply.status)
  }
  const retryAfterSeconds = Math.max(1, Math.ceil(reply.retryAfterSeconds))
  c.header('Retry-After', String(retryAfterSeconds))
  return c.json(fail(reply.code, { ...reply.details, retryAfterSeconds }), reply.status)
}

/** Registers one route under /api/projects/:projectId; see the file comment for the order. */
export function projectRoute<I = undefined, B = undefined>(
  app: Hono<AuthEnv>,
  deps: ProjectRouteDeps,
  spec: ProjectRouteSpec<I, B>,
): void {
  if (spec.path !== '' && !spec.path.startsWith('/')) {
    throw new Error('projectRoute: the path must be empty or start with /')
  }
  if (spec.method !== 'get' && spec.validate === undefined) {
    throw new Error('projectRoute: a write method needs validate')
  }
  const session = requireSession(deps.sessions, deps.cookie)
  const handler = async (c: Parameters<typeof session>[0]): Promise<Response> => {
    const projectId = parseId(c.req.param('projectId'))
    if (projectId === null) return c.json(fail('not_found'), 404)

    let input = undefined as I
    if (spec.validate !== undefined) {
      const body = await readJsonObject(c)
      if (body === null) return c.json(fail('invalid_request'), 400)
      const validated = spec.validate(body)
      if (!validated.ok) return c.json(fail('validation_failed', { fields: validated.fields }), 400)
      input = validated.value
    }

    const tokenHash = c.get('tokenHash')
    const userId = c.get('user').userId
    let before = undefined as B
    if (spec.beforeScope !== undefined) {
      const result = await spec.beforeScope({ tokenHash, userId, projectId, input })
      if (!isOk(result)) return sendError(c, result.reply)
      before = result.value
    }

    const reply = await replyOf(
      deps.runScope,
      { tokenHash, userId, projectId, mode: spec.mode },
      (tx, scope) => spec.handler(tx, scope, input, before),
    )
    if (!isOk(reply)) return sendError(c, reply)
    reply.committed?.()
    return c.json(ok(reply.data), reply.status)
  }
  registered.add(session)
  registered.add(handler)
  app.on(METHODS[spec.method], `${PROJECT_ROUTE_PREFIX}${spec.path}`, session, handler)
}
