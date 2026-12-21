// The project scope (decision 0011 §4): the only way to run SQL inside a project. One transaction
// per call; inside it app_project_access answers whether the session may enter the project, and
// only then is the scope written with set_config(..., true), which ends with the transaction
// (commit, rollback or a broken connection alike). Never a session-level SET: a pooled connection
// would carry one request's scope into the next.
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
  }
}

/**
 * Runs `fn` inside the project, or returns null (nothing run) when the session may not enter it:
 * the project does not exist, the user cannot see it, its account is not active or the session is
 * no longer valid, all alike. Isolation stays READ COMMITTED; `read` makes the transaction READ
 * ONLY. If `fn` throws, the transaction rolls back and the error propagates. Not re-entrant: a call
 * inside an open scope throws NestedScopeError before touching the database.
 */
export async function runInProjectScope<T>(
  db: Kysely<Database>,
  request: ScopeRequest,
  fn: (tx: ScopedDb, scope: ProjectScope) => Promise<T>,
): Promise<{ readonly value: T } | null> {
  if (openScope.getStore() !== undefined) throw new NestedScopeError()
  if (!UUID.test(request.projectId)) throw new Error('runInProjectScope: malformed project id')
  const builder = db.transaction()
  const transaction = request.mode === 'read' ? builder.setAccessMode('read only') : builder
  return openScope.run(true, () =>
    transaction.execute(async (trx) => {
      const access = await sql<AccessRow>`
        select account_id, account_role, is_member, role_keys, party_id, project_status,
               has_definition
          from public.app_project_access(${request.tokenHash}, ${request.projectId}::uuid)`.execute(
        trx,
      )
      if (access.rows.length > 1) throw broken('more than one row')
      const row = access.rows[0]
      if (row === undefined) return null
      const scope = scopeOf(row, request)
      await sql`
        select pg_catalog.set_config('app.account_id', ${scope.accountId}, true),
               pg_catalog.set_config('app.project_id', ${scope.projectId}, true)`.execute(trx)
      return { value: await fn(trx as ScopedDb, scope) }
    }),
  )
}
