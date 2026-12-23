// What may be logged about a database (or driver) error: its class only. The message and detail
// of a PostgreSQL error can quote parameter values (decision 0010 §9), so they are never logged.

/** SQLSTATE of a cancelled statement (statement_timeout). */
export const QUERY_CANCELED = '57014'
/** Raised by the login functions for an invalid argument (db/migrations/README.md). */
export const INVALID_ARGUMENT = 'QK010'

export type DbErrorContext = {
  readonly sqlstate?: string
  readonly routine?: string
  /** For a driver error without a code: which known kind it is (never its message). */
  readonly kind?: string
}

const SAFE_CODE = /^[A-Za-z0-9_]{1,32}$/

const field = (error: unknown, name: 'code' | 'routine'): string | undefined => {
  if (typeof error !== 'object' || error === null || !(name in error)) return undefined
  const value: unknown = (error as Record<string, unknown>)[name]
  return typeof value === 'string' && SAFE_CODE.test(value) ? value : undefined
}

/** Node socket and DNS errors that mean the database cannot be reached. */
const NODE_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'ECONNRESET',
  'EHOSTUNREACH',
])

/**
 * SQLSTATEs that mean the database is not there for us right now: invalid_catalog_name (the
 * database does not exist), admin/crash shutdown and cannot_connect_now, too_many_connections.
 * The whole class 08 (connection exception) is matched separately.
 */
const SQLSTATE_UNAVAILABLE = new Set(['3D000', '57P01', '57P02', '57P03', '53300'])

/**
 * It is reached and has no room for the query: disk_full, which is also what it says when a parallel query
 * finds no shared memory, and out_of_memory. Trying again helps when many asked at once, not when the
 * disk is full: somebody has to look, so it is logged as an error.
 */
const SQLSTATE_NO_ROOM = new Set(['53100', '53200'])

/**
 * pg's own connection errors, which carry no code. Matched by their exact text, which is never
 * logged: only the kind on the right is.
 */
const PG_CONNECTION_MESSAGES: Readonly<Record<string, string>> = {
  'timeout exceeded when trying to connect': 'pg_pool_connect_timeout',
  'Connection terminated due to connection timeout': 'pg_connect_timeout',
  'Connection terminated unexpectedly': 'pg_connection_lost',
  'Client has encountered a connection error and is not queryable': 'pg_connection_lost',
  // The server is closing: whoever waited without a connection (decision 0018) comes back to this.
  'Cannot use a pool after calling end on the pool': 'pg_pool_ended',
}

function pgConnectionKind(error: unknown): string | undefined {
  if (!(error instanceof Error) || field(error, 'code') !== undefined) return undefined
  return Object.hasOwn(PG_CONNECTION_MESSAGES, error.message)
    ? PG_CONNECTION_MESSAGES[error.message]
    : undefined
}

/** `{ sqlstate, routine, kind }` of a pg error (or a Node error code such as ECONNREFUSED). */
export function dbErrorContext(error: unknown): DbErrorContext {
  const sqlstate = field(error, 'code')
  const routine = field(error, 'routine')
  const kind = pgConnectionKind(error)
  return {
    ...(sqlstate === undefined ? {} : { sqlstate }),
    ...(routine === undefined ? {} : { routine }),
    ...(kind === undefined ? {} : { kind }),
  }
}

export const sqlstateOf = (error: unknown): string | undefined => field(error, 'code')

/**
 * The fixed message of QK010 (db/migrations/README.md): `auth:` from the login functions (0007),
 * `app:` from the account and project functions (0008). It names the argument, never its value.
 */
const INVALID_ARGUMENT_MESSAGE = /^(?:app|auth): invalid argument (p_[a-z0-9_]{1,40})$/

/**
 * The argument a QK010 error names (`p_timezone`), or undefined for any other error. The message
 * is read only to pick the name out of its fixed form; it is never logged or sent back.
 */
export function invalidArgumentOf(error: unknown): string | undefined {
  if (sqlstateOf(error) !== INVALID_ARGUMENT || !(error instanceof Error)) return undefined
  return INVALID_ARGUMENT_MESSAGE.exec(error.message)?.[1]
}

/** How many `cause` links are followed when looking for a connection failure. */
const MAX_CAUSE_DEPTH = 4

/**
 * The error itself or the first of its causes that says the database cannot be reached or has no room: a
 * Node socket or DNS error, SQLSTATE class 08, 3D000, 57P01–57P03, 53100, 53200, 53300, or one of pg's
 * code-less connection errors; undefined for any other error. Such a request gets 503 service_busy, not 500.
 */
export function connectionFailureOf(error: unknown): unknown {
  let current: unknown = error
  for (let depth = 0; depth <= MAX_CAUSE_DEPTH && current !== undefined; depth += 1) {
    const code = field(current, 'code')
    if (code !== undefined) {
      if (NODE_CONNECTION_CODES.has(code) || SQLSTATE_UNAVAILABLE.has(code)) return current
      if (SQLSTATE_NO_ROOM.has(code)) return current
      if (/^08[0-9A-Z]{3}$/.test(code)) return current
    } else if (pgConnectionKind(current) !== undefined) {
      return current
    }
    current = current instanceof Error ? current.cause : undefined
  }
  return undefined
}

/** Of what connectionFailureOf gives: whether the database was reached and had no room for the query. */
export const isOutOfRoom = (failure: unknown): boolean =>
  SQLSTATE_NO_ROOM.has(sqlstateOf(failure) ?? '')
