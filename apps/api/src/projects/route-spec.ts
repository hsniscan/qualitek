// The parts of a project route (project-route.ts): what its author writes and what its handler gets.
import type { CompiledRecords, RecordAction } from '@qualitek/engine'
import type { ProjectScope, ScopeMode, ScopeRequest, ScopedDb } from '@qualitek/db/query'
import type { AuthStore } from '../auth/auth-store.ts'
import type { CookieSettings } from '../auth/session-token.ts'
import type { AccessReader } from './access/access-reader.ts'
import type { ChangeSlots } from './change-slots.ts'
import type { AtOnce } from './at-once.ts'
import type {
  FoundBy,
  FoundForRecord,
  FoundForRecords,
  FoundForView,
  RecordAccess,
  RecordsAccess,
  ScopedAccess,
  ViewAccess,
} from './access/route-access.ts'
import type { ProjectErrorReply, ProjectReply } from './project-reply.ts'
import type { RawParams } from './route-params.ts'
import type { ArrangementStore } from './views/arrangement-sql.ts'

/** runInProjectScope bound to the application's Kysely instance (or a fake in unit tests). */
export type ScopeRunner = <T>(
  request: ScopeRequest,
  fn: (tx: ScopedDb, scope: ProjectScope) => Promise<T>,
) => Promise<{ readonly value: T } | null>

export type Validated<I> =
  | { readonly ok: true; readonly value: I }
  | { readonly ok: false; readonly fields: readonly unknown[] }

/** What beforeScope is told. `params` is there only when the route has any. */
export interface BeforeContext<I, P> {
  readonly userId: string
  readonly projectId: string
  readonly input: I
  readonly params?: P
}

export type BeforeResult<B> = Promise<
  | { readonly ok: true; readonly value: B }
  | { readonly ok: false; readonly reply: ProjectErrorReply }
>

/**
 * Runs before the scope, outside any transaction, for what cannot or should not be done inside it
 * (the application role cannot read `account`; heavy work must not hold a connection). `input` is
 * the validated body (undefined without `validate`). `ok: true` opens the scope and hands `value`
 * to the handler; `ok: false` sends the error reply as it is and the scope never opens. See
 * project-route.ts for what may be called here.
 */
export type BeforeScope<I, B, P = undefined> = (
  ctx: BeforeContext<I, P> & { readonly tokenHash: Buffer },
) => BeforeResult<B>

/** The same before a record route: without the session hash, which it could hand to the handler. */
export type BeforeRecords<I, B, P = undefined> = (ctx: BeforeContext<I, P>) => BeforeResult<B>

export type ProjectMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

interface RouteSpec<I, P> {
  readonly method: ProjectMethod
  /** The path below /api/projects/:projectId: '' or starting with '/'. */
  readonly path: string
  readonly mode: ScopeMode
  /** Required when the path has a `:name` of its own: validates it and the query. */
  readonly params?: (raw: RawParams) => Validated<P>
  /** Required for every method but get: validates the JSON body before the scope opens. `raw`: its bytes as they came. */
  readonly validate?: (body: Record<string, unknown>, raw: Uint8Array) => Validated<I>
  /**
   * For a route whose work keeps the main thread busy: how many requests of one person run at the same
   * time. Asked before the body is read; one more gets 503 service_busy at once.
   */
  readonly atOnce?: AtOnce
  /**
   * For a route whose work takes a connection for long: how many requests of all people together run at
   * the same time. One more waits in memory, without a connection, and gets 503 service_busy when its
   * turn does not come. Asked when the body is there and checked, so that nobody keeps a place by
   * sending slowly. Not for a route that asks for a slot of `changes` as well: one request has one.
   */
  readonly inAll?: ChangeSlots
}

/**
 * Whoever promises the handler parameters of a type also says how they are checked. Beside the spec
 * in the signatures of projectRoute, because P is found out from `params` itself.
 */
export type NeedsParams<P> = [P] extends [undefined]
  ? unknown
  : { readonly params: (raw: RawParams) => Validated<P> }

/** A route whose handler works with the project's transaction. */
export interface ProjectRouteSpec<
  I,
  B,
  P = undefined,
  A extends ScopedAccess = ScopedAccess,
> extends RouteSpec<I, P> {
  /** Who may call it; asked before the handler. */
  readonly access: A
  readonly beforeScope?: BeforeScope<I, B, P>
  readonly handler: (
    tx: ScopedDb,
    scope: ProjectScope,
    input: I,
    before: B,
    asked: FoundBy<A> & { readonly params: P },
  ) => Promise<ProjectReply>
}

/** Everything a record handler gets. `records` are the functions of RecordRouteDeps. */
export interface RecordWork<F, I, B, P> extends FoundForRecords {
  readonly scope: ProjectScope
  readonly records: F
  readonly input: I
  readonly before: B
  readonly params: P
}

/** A route on one record type: the gate asks for its grant and hands it over. */
export interface RecordRouteSpec<F, I, B, P, X extends RecordAction> extends RouteSpec<I, P> {
  readonly access: RecordAccess<I, P, X>
  readonly beforeScope?: BeforeRecords<I, B, P>
  readonly handler: (work: RecordWork<F, I, B, P> & FoundForRecord<X>) => Promise<ProjectReply>
}

/** A route on record types only the handler finds out: it asks `access` for each grant itself. */
export interface RecordsRouteSpec<F, I, B, P> extends RouteSpec<I, P> {
  readonly access: RecordsAccess
  readonly beforeScope?: BeforeRecords<I, B, P>
  readonly handler: (work: RecordWork<F, I, B, P>) => Promise<ProjectReply>
}

/** What the handler of a table gets: the table as this person has it, and no transaction. */
export interface ViewWork<I, P> extends FoundForView {
  readonly scope: ProjectScope
  readonly input: I
  readonly params: P
  /** How this person has arranged this table: the one thing such a route may write. */
  readonly own: ArrangementStore
}

/** A route on one table of the menu: the gate asks whether the person has it (decision 0021 §4). */
export interface ViewRouteSpec<I, P> extends RouteSpec<I, P> {
  readonly beforeScope?: undefined
  readonly access: ViewAccess<P>
  readonly handler: (work: ViewWork<I, P>) => Promise<ProjectReply>
}

export interface ProjectRouteDeps {
  /** Resolves the session (requireSession). */
  readonly sessions: AuthStore
  readonly cookie: CookieSettings
  readonly runScope: ScopeRunner
  /** One for the whole application: what its changes may take of the connection pool. */
  readonly changes: ChangeSlots
  /** One for the whole application: it keeps the compiled definitions. */
  readonly reader: AccessReader
}

/** What the record functions work with beside the transaction: the rights and the record types. */
export interface RecordKnowledge extends FoundForRecords {
  readonly models: CompiledRecords
}

export interface RecordRouteDeps<F> extends ProjectRouteDeps {
  /**
   * Binds the record functions to the transaction of one request. Each of them asks for a
   * RecordGrant, and none hands the transaction on.
   */
  readonly records: (tx: ScopedDb, scope: ProjectScope, known: RecordKnowledge) => F
}

/** A spec of any kind; which handler it has follows from the kind of its access. */
export type AnySpec<F, I, B, P> =
  | ProjectRouteSpec<I, B, P>
  | RecordRouteSpec<F, I, B, P, RecordAction>
  | RecordsRouteSpec<F, I, B, P>
  | ViewRouteSpec<I, P>
