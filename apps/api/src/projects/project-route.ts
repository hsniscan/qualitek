// Routes inside a project (decision 0011 §4). Every route under /api/projects/:projectId is
// registered with projectRoute, which does, in this order: the session (requireSession), the path
// id (404 without touching the database), the body (read and validated for write routes), an
// optional call before the scope, and only then the handler inside runInProjectScope. A handler
// receives the scoped transaction, the scope, the validated input and what the call before the
// scope returned: never the context, the pool or the unscoped Kysely instance. The scope is not a
// middleware: Hono catches a handler's error inside, and a middleware would then commit.
// The transaction commits only when the handler returns a success reply. An error reply rolls
// everything the handler wrote back and is still sent to the client; a thrown error rolls back
// too and answers 500.
import type { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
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
  | { readonly ok: true; readonly status: 200 | 201; readonly data: unknown }
  | {
      readonly ok: false
      readonly status: ContentfulStatusCode
      readonly code: string
      readonly details?: unknown
    }

export const replyOk = (data: unknown, status: 200 | 201 = 200): ProjectReply => ({
  ok: true,
  status,
  data,
})

/** Answered the same way as a project the session may not enter. */
export const replyNotFound: ProjectReply = { ok: false, status: 404, code: 'not_found' }

export type Validated<I> =
  | { readonly ok: true; readonly value: I }
  | { readonly ok: false; readonly fields: readonly unknown[] }

export type ProjectMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

export interface ProjectRouteSpec<I, B> {
  readonly method: ProjectMethod
  /** The path below /api/projects/:projectId: '' or starting with '/'. */
  readonly path: string
  readonly mode: ScopeMode
  /** Required for every method but get: validates the JSON body before the scope opens. */
  readonly validate?: (body: Record<string, unknown>) => Validated<I>
  /**
   * Runs before the scope, outside any transaction, for what cannot be read inside it (the
   * application role cannot read `account`). Only session-filtered store calls belong here.
   */
  readonly beforeScope?: (session: { readonly tokenHash: Buffer }) => Promise<B>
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
  readonly reply: ProjectReply & { readonly ok: false }
  constructor(reply: ProjectReply & { readonly ok: false }) {
    super('project handler answered an error; transaction rolled back')
    this.reply = reply
  }
}

/** The handler's reply; an error reply is thrown so the transaction rolls back. */
async function committedOnlyOnSuccess(run: () => Promise<ProjectReply>): Promise<ProjectReply> {
  const reply = await run()
  if (!reply.ok) throw new RollbackReply(reply)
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
    const before = (await spec.beforeScope?.({ tokenHash })) as B
    const reply = await replyOf(
      deps.runScope,
      { tokenHash, userId: c.get('user').userId, projectId, mode: spec.mode },
      (tx, scope) => spec.handler(tx, scope, input, before),
    )
    return reply.ok
      ? c.json(ok(reply.data), reply.status)
      : c.json(fail(reply.code, reply.details), reply.status)
  }
  registered.add(session)
  registered.add(handler)
  app.on(METHODS[spec.method], `${PROJECT_ROUTE_PREFIX}${spec.path}`, session, handler)
}
