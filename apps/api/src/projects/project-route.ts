// Routes inside a project (decision 0011 §4). Every route under /api/projects/:projectId is
// registered with projectRoute, which does, in this order: the session (requireSession), the path
// id (404 without touching the database), how many requests of the person run already (atOnce, where
// the route has it), the other parameters of the address (params), the body (read and validated for
// write routes), its place among those of all people (inAll, where the route has it), an optional
// call before the scope (beforeScope), and only then, inside runInProjectScope, the gate and the
// handler. The scope is not a middleware: Hono catches a handler's error inside, and a middleware
// would then commit. A writing route whose functions lock for themselves waits for a slot before its
// scope opens (change-slots.ts); one that writes records needs none, its scope waits without a
// connection (decision 0018).
//
// The gate (decision 0014 §11, access/) asks what the route's `access` says before the handler
// runs; a refusal never calls it. The kind of `access` also decides what the handler gets:
//   - most kinds: the scoped transaction, the scope, the validated input, what beforeScope returned
//     and what the gate found out, with the parameters of the address;
//   - `record` and `records`: one object with the permission and the record functions, which ask for
//     it. No transaction and no session hash, so it can call nothing that locks the project more
//     strongly than the scope did, and nothing that forgets to ask;
//   - `view`: the table as this person has it, its grant and its stamp, and no transaction either, but
//     what reads and writes this person's own arrangement of it.
// No handler gets the context, the pool or the unscoped Kysely instance.
//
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
import type { RecordAction } from '@qualitek/engine'
import type { ProjectScope, ScopeMode, ScopeRequest, ScopedDb } from '@qualitek/db/query'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import { ok } from '../envelope.ts'
import { readJsonBody } from '../request-body.ts'
import { ChangesBusyError } from './change-slots.ts'
import { askGate } from './access/gate.ts'
import {
  checkAccess,
  isRecordKind,
  locksForItself,
  locksProject,
  type FoundForRecords,
  type FoundForView,
  type RouteAccess,
  type ScopedAccess,
} from './access/route-access.ts'
import { parseId } from './ids.ts'
import {
  isOk,
  replyNotFound,
  sendError,
  type ProjectErrorReply,
  type ProjectReply,
} from './project-reply.ts'
import { hasPathParams, rawParams } from './route-params.ts'
import type {
  AnySpec,
  BeforeContext,
  BeforeResult,
  NeedsParams,
  ProjectMethod,
  ProjectRouteDeps,
  ProjectRouteSpec,
  RecordRouteDeps,
  RecordRouteSpec,
  RecordsRouteSpec,
  ScopeRunner,
  ViewRouteSpec,
} from './route-spec.ts'
import { arrangementStore } from './views/arrangement-sql.ts'

export * from './project-reply.ts'
export type * from './route-spec.ts'

export const PROJECT_ROUTE_PREFIX = '/api/projects/:projectId'

/** A route as it was registered; for the route-table test. */
export interface RegisteredRoute {
  readonly mode: ScopeMode
  readonly access: RouteAccess
}

/** Every function projectRoute registered; the route-table test checks against it. */
const registered = new WeakMap<object, RegisteredRoute>()

/** What a route handler was registered with, or undefined when projectRoute did not register it. */
export const registeredRoute = (handler: unknown): RegisteredRoute | undefined =>
  typeof handler === 'function' ? registered.get(handler) : undefined

/** Whether a route handler was registered by projectRoute. */
export const isProjectRouteHandler = (handler: unknown): boolean =>
  registeredRoute(handler) !== undefined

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

const isRecordSpec = <F, I, B, P>(
  spec: AnySpec<F, I, B, P>,
): spec is RecordRouteSpec<F, I, B, P, RecordAction> | RecordsRouteSpec<F, I, B, P> =>
  isRecordKind(spec.access.kind)

const isViewSpec = <F, I, B, P>(spec: AnySpec<F, I, B, P>): spec is ViewRouteSpec<I, P> =>
  spec.access.kind === 'view'

type Deps<F> = ProjectRouteDeps & Partial<RecordRouteDeps<F>>

const nothingBefore = <B>(): Awaited<BeforeResult<B>> => ({ ok: true, value: undefined as B })

/** What the client sent, checked. */
interface Sent<I, P> {
  readonly ok: true
  readonly input: I
  readonly params: P
}

/** Everything known of a request when its scope opens. */
interface Known<I, B, P> extends Omit<Sent<I, P>, 'ok'> {
  readonly tokenHash: Buffer
  readonly before: B
}

const badRequest = (
  code: 'invalid_request' | 'validation_failed',
  details?: Readonly<Record<string, unknown>>,
): ProjectErrorReply => ({
  ok: false,
  status: 400,
  code,
  ...(details === undefined ? {} : { details }),
})

/** The parameters of the address and then the body, each as its validation returned it. */
async function readRequest<F, I, B, P>(
  c: Context<AuthEnv>,
  spec: AnySpec<F, I, B, P>,
): Promise<Sent<I, P> | ProjectErrorReply> {
  let params = undefined as P
  if (spec.params !== undefined) {
    const checked = spec.params(rawParams(c))
    if (!isOk(checked)) return badRequest('validation_failed', { fields: checked.fields })
    params = checked.value
  }
  if (spec.validate === undefined) return { ok: true, params, input: undefined as I }
  const body = await readJsonBody(c)
  if (body === null) return badRequest('invalid_request')
  const checked = spec.validate(body.value, body.raw)
  if (!isOk(checked)) return badRequest('validation_failed', { fields: checked.fields })
  return { ok: true, params, input: checked.value }
}

/** Before a record route the session hash is left out: the handler could get it from there. */
async function runBefore<F, I, B, P>(
  spec: AnySpec<F, I, B, P>,
  context: BeforeContext<I, P>,
  tokenHash: Buffer,
): BeforeResult<B> {
  if (isRecordSpec(spec)) {
    return spec.beforeScope === undefined ? nothingBefore<B>() : spec.beforeScope(context)
  }
  return spec.beforeScope === undefined
    ? nothingBefore<B>()
    : spec.beforeScope({ ...context, tokenHash })
}

/** The gate and then the handler, in the scope. */
async function work<F, I, B, P>(
  deps: Deps<F>,
  spec: AnySpec<F, I, B, P>,
  tx: ScopedDb,
  scope: ProjectScope,
  { tokenHash, input, before, params }: Known<I, B, P>,
): Promise<ProjectReply> {
  const writes = spec.mode !== 'read'
  const { reader } = deps
  const asked = await askGate(spec.access, { tx, scope, tokenHash, input, params, writes, reader })
  if (!isOk(asked)) return asked.reply
  // As below: what was found follows from the kind of the access.
  if (isViewSpec(spec)) {
    const found = asked.found as FoundForView
    const whose = { tokenHash, projectId: scope.projectId, viewId: found.view.id }
    return spec.handler({ ...found, scope, input, params, own: arrangementStore(tx, whose) })
  }
  if (!isRecordSpec(spec)) {
    return spec.handler(tx, scope, input, before, { ...asked.found, params })
  }
  if (deps.records === undefined) throw new Error('projectRoute: no record functions')
  // What was found follows from the kind of the access (FoundForRecord), which the types of
  // projectRoute tie to the handler; the union of all kinds does not show it any more.
  const found = asked.found as FoundForRecords
  const records = deps.records(tx, scope, { ...found, models: reader.models(found.access) })
  return spec.handler({ ...found, scope, records, input, before, params } as never)
}

/** What the types say already, for a spec whose type was forced; stops the server from starting. */
function checkSpec<F, I, B, P>(deps: Deps<F>, spec: AnySpec<F, I, B, P>): void {
  if (spec.path !== '' && !spec.path.startsWith('/')) {
    throw new Error('projectRoute: the path must be empty or start with /')
  }
  if (spec.method !== 'get' && spec.validate === undefined) {
    throw new Error('projectRoute: a write method needs validate')
  }
  if (hasPathParams(spec.path) && spec.params === undefined) {
    throw new Error('projectRoute: a :name in the path needs params')
  }
  checkAccess(spec.access, spec.mode)
  if (isRecordSpec(spec) && deps.records === undefined) {
    throw new Error('projectRoute: a record route needs the record functions')
  }
}

/** Registers one route under /api/projects/:projectId; see the file comment for the order. */
export function projectRoute<
  I = undefined,
  B = undefined,
  P = undefined,
  A extends ScopedAccess = ScopedAccess,
>(
  app: Hono<AuthEnv>,
  deps: ProjectRouteDeps,
  spec: ProjectRouteSpec<I, B, P, A> & NeedsParams<P>,
): void
export function projectRoute<
  F,
  I = undefined,
  B = undefined,
  P = undefined,
  X extends RecordAction = RecordAction,
>(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<F>,
  spec: RecordRouteSpec<F, I, B, P, X> & NeedsParams<P>,
): void
export function projectRoute<F, I = undefined, B = undefined, P = undefined>(
  app: Hono<AuthEnv>,
  deps: RecordRouteDeps<F>,
  spec: RecordsRouteSpec<F, I, B, P> & NeedsParams<P>,
): void
export function projectRoute<I = undefined, P = undefined>(
  app: Hono<AuthEnv>,
  deps: ProjectRouteDeps,
  spec: ViewRouteSpec<I, P> & NeedsParams<P>,
): void
export function projectRoute<F, I, B, P>(
  app: Hono<AuthEnv>,
  deps: Deps<F>,
  spec: AnySpec<F, I, B, P>,
): void {
  checkSpec(deps, spec)
  const { access, mode } = spec
  const lock = locksProject(access, mode) ? ({ projectLock: 'share' } as const) : {}
  const changes = locksForItself(access, mode)
  const session = requireSession(deps.sessions, deps.cookie)
  /** From what comes before the scope to the answer. */
  const answer = async (
    c: Context<AuthEnv>,
    projectId: string,
    { input, params }: Sent<I, P>,
  ): Promise<Response> => {
    const tokenHash = c.get('tokenHash')
    const userId = c.get('user').userId
    const context = { userId, projectId, input, ...(spec.params === undefined ? {} : { params }) }
    const entered = await runBefore(spec, context, tokenHash)
    if (!isOk(entered)) return sendError(c, entered.reply)
    const before = entered.value

    const inScope = (): Promise<ProjectReply> =>
      replyOf(deps.runScope, { tokenHash, userId, projectId, mode, ...lock }, (tx, scope) =>
        work(deps, spec, tx, scope, { tokenHash, input, before, params }),
      )
    const of = { key: projectId, person: userId }
    const reply = changes ? await deps.changes.run(of, inScope) : await inScope()
    if (!isOk(reply)) return sendError(c, reply)
    reply.committed?.()
    return c.json(ok(reply.data), reply.status)
  }
  const handler = async (c: Parameters<typeof session>[0]): Promise<Response> => {
    const projectId = parseId(c.req.param('projectId'))
    if (projectId === null) return sendError(c, replyNotFound)
    const { userId } = c.get('user')
    const leave = spec.atOnce?.enter(userId)
    // The same answer as when no slot comes: 503 service_busy, from app.onError.
    if (leave === null) throw new ChangesBusyError('too many of one person at once')
    try {
      const sent = await readRequest(c, spec)
      if (!isOk(sent)) return sendError(c, sent)
      if (spec.inAll === undefined) return await answer(c, projectId, sent)
      // by person and not by project: those who write into one project do not wait for each other
      const of = { key: userId, person: userId }
      return await spec.inAll.run(of, () => answer(c, projectId, sent))
    } finally {
      leave?.()
    }
  }
  registered.set(session, { mode, access })
  registered.set(handler, { mode, access })
  app.on(METHODS[spec.method], `${PROJECT_ROUTE_PREFIX}${spec.path}`, session, handler)
}
