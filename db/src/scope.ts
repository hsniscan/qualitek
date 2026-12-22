// The project scope (decision 0011 §4): the only way to run SQL inside a project. One transaction
// per call; inside it app_project_access answers whether the session may enter the project, and
// only then is the scope written with set_config(..., true), which ends with the transaction
// (commit, rollback or a broken connection alike). Never a session-level SET: a pooled connection
// would carry one request's scope into the next.
// A route that writes records asks for the project row FOR SHARE (`projectLock`). The lock comes
// first and who is asking and the current definition are read after it: the paths that change them
// hold the same row FOR NO KEY UPDATE, so a write either ends before the change or sees it. Such a
// scope locks no account row and calls no function that does, or that locks the project more
// strongly: that would turn the lock order round. No other route asks for the lock, because their
// functions lock for themselves, the account row first.
import { AsyncLocalStorage } from 'node:async_hooks'
import { sql, type Kysely, type Transaction } from 'kysely'
import type { Database } from './kysely.ts'

declare const scoped: unique symbol

/**
 * The transaction handle of one project scope. Branded: only runInProjectScope makes one, so a
 * function that takes a ScopedDb cannot be handed the pool or the unscoped Kysely instance.
 */
export type ScopedDb = Transaction<Database> & { readonly [scoped]: true }

export const ACCOUNT_ROLES = ['owner', 'project_manager', 'member'] as const
export type AccountRole = (typeof ACCOUNT_ROLES)[number]

export const PROJECT_STATUSES = ['active', 'archived'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/** What was read under the lock of a scope that asked for `projectLock`. */
export interface LockedProject {
  /** The version a record is validated against and written with; null: nothing may be written. */
  readonly definitionVersionId: string | null
}

/** Who is working in which project, as app_project_access answered inside the transaction. */
export interface ProjectScope {
  readonly userId: string
  readonly accountId: string
  readonly projectId: string
  /** Null without an account membership (a project member only). */
  readonly accountRole: AccountRole | null
  /** Whether the user has an active project membership. */
  readonly isMember: boolean
  readonly roleKeys: readonly string[]
  readonly partyId: string | null
  readonly projectStatus: ProjectStatus
  readonly hasDefinition: boolean
  /**
   * The current definition, read in the same row as the roles: rights are worked out from the two
   * together (decision 0014 §11). Null while nothing is installed.
   */
  readonly definitionVersionId: string | null
  /** Only in a scope that asked for `projectLock`; everything above was read under it too. */
  readonly locked?: LockedProject
}

export type ScopeMode = 'read' | 'write'

export interface ScopeRequest {
  /** SHA-256 of the session token; resolved again by the database, never logged. */
  readonly tokenHash: Buffer
  /** The user the session resolved to before the scope (reported back in the scope). */
  readonly userId: string
  /** A lower-case UUID. */
  readonly projectId: string
  /** `read` runs the transaction READ ONLY. */
  readonly mode: ScopeMode
  /**
   * `share` for a route that writes records, and only for one (decision 0011 §4): locks the project
   * row before `fn` until the transaction ends. Needs mode `write`. The wait is one statement, so
   * the pool's statement_timeout bounds it (then 503 service_busy).
   */
  readonly projectLock?: 'share'
}

/** Thrown when runInProjectScope is called while a scope is already open in the same call chain. */
export class NestedScopeError extends Error {
  override readonly name = 'NestedScopeError'
  constructor() {
    super('runInProjectScope called inside a project scope')
  }
}

const openScope = new AsyncLocalStorage<true>()

interface AccessRow {
  readonly account_id: unknown
  readonly account_role: unknown
  readonly is_member: unknown
  readonly role_keys: unknown
  readonly party_id: unknown
  readonly project_status: unknown
  readonly has_definition: unknown
  readonly current_definition_id: unknown
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const broken = (what: string): Error => new Error(`app_project_access returned ${what}`)

function oneOf<T extends string>(values: readonly T[], value: unknown, what: string): T {
  const found = values.find((v) => v === value)
  if (found === undefined) throw broken(`an unknown ${what}`)
  return found
}

/** The access row as a scope; a row that breaks the function's contract throws. */
function scopeOf(row: AccessRow, request: ScopeRequest): ProjectScope {
  if (typeof row.account_id !== 'string' || !UUID.test(row.account_id)) {
    throw broken('a malformed account id')
  }
  if (typeof row.is_member !== 'boolean' || typeof row.has_definition !== 'boolean') {
    throw broken('a malformed flag')
  }
  const roleKeys = row.role_keys
  if (!Array.isArray(roleKeys) || !roleKeys.every((key) => typeof key === 'string')) {
    throw broken('malformed role keys')
  }
  const partyId = row.party_id
  if (partyId !== null && (typeof partyId !== 'string' || !UUID.test(partyId))) {
    throw broken('a malformed party id')
  }
  const versionId = row.current_definition_id
  if (versionId !== null && (typeof versionId !== 'string' || !UUID.test(versionId))) {
    throw broken('a malformed definition version id')
  }
  if (row.has_definition !== (versionId !== null)) throw broken('two answers about the definition')
  return {
    userId: request.userId,
    accountId: row.account_id,
    projectId: request.projectId,
    accountRole:
      row.account_role === null ? null : oneOf(ACCOUNT_ROLES, row.account_role, 'account role'),
    isMember: row.is_member,
    roleKeys: Object.freeze([...roleKeys]),
    partyId,
    projectStatus: oneOf(PROJECT_STATUSES, row.project_status, 'project status'),
    hasDefinition: row.has_definition,
    definitionVersionId: versionId,
  }
}

/** Asks in a statement of its own, so the answer is as new as the moment it is asked. */
async function readAccess(
  trx: Transaction<Database>,
  request: ScopeRequest,
): Promise<ProjectScope | null> {
  const access = await sql<AccessRow>`
    select account_id, account_role, is_member, role_keys, party_id, project_status,
           has_definition, current_definition_id
      from public.app_project_access(${request.tokenHash}, ${request.projectId}::uuid)`.execute(trx)
  if (access.rows.length > 1) throw broken('more than one row')
  const row = access.rows[0]
  return row === undefined ? null : scopeOf(row, request)
}

/** Locks the project row and then asks everything again: what came before the wait may be old. */
async function lockAndReadAgain(
  trx: Transaction<Database>,
  request: ScopeRequest,
): Promise<ProjectScope | null> {
  // After a wait this statement returns the row as the change it waited for left it.
  const project = await trx
    .selectFrom('project')
    .select('current_definition_id')
    .where('id', '=', request.projectId)
    .forShare()
    .executeTakeFirst()
  if (project === undefined) return null
  const scope = await readAccess(trx, request)
  if (scope === null) return null
  return { ...scope, locked: { definitionVersionId: project.current_definition_id } }
}

/**
 * Runs `fn` inside the project, or returns null (nothing run) when the session may not enter it:
 * the project does not exist, the user cannot see it, its account is not active or the session is
 * no longer valid, all alike. With `projectLock` that is asked before the lock (who may not enter
 * waits for nothing) and again under it. The isolation level is READ COMMITTED whatever the
 * database's default is: at a higher one the second answer would come from the snapshot taken
 * before the wait. `read` makes the transaction READ ONLY. If `fn` throws, the transaction rolls
 * back and the error propagates. Not re-entrant: a call inside an open scope throws
 * NestedScopeError before touching the database.
 */
export async function runInProjectScope<T>(
  db: Kysely<Database>,
  request: ScopeRequest,
  fn: (tx: ScopedDb, scope: ProjectScope) => Promise<T>,
): Promise<{ readonly value: T } | null> {
  if (openScope.getStore() !== undefined) throw new NestedScopeError()
  if (!UUID.test(request.projectId)) throw new Error('runInProjectScope: malformed project id')
  if (request.projectLock !== undefined && request.mode !== 'write') {
    throw new Error('runInProjectScope: a read scope cannot lock the project')
  }
  const builder = db.transaction().setIsolationLevel('read committed')
  const transaction = request.mode === 'read' ? builder.setAccessMode('read only') : builder
  return openScope.run(true, () =>
    transaction.execute(async (trx) => {
      const entered = await readAccess(trx, request)
      if (entered === null) return null
      await sql`
        select pg_catalog.set_config('app.account_id', ${entered.accountId}, true),
               pg_catalog.set_config('app.project_id', ${entered.projectId}, true)`.execute(trx)
      const scope =
        request.projectLock === undefined ? entered : await lockAndReadAgain(trx, request)
      if (scope === null) return null
      return { value: await fn(trx as ScopedDb, scope) }
    }),
  )
}
