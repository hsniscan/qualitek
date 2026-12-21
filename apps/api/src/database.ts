import pg from 'pg'
import { dbErrorContext } from './db-error.ts'
import type { Logger } from './logger.ts'

/** Resolves true when the database answers, false (or rejects) when it does not. */
export type DatabaseProbe = () => Promise<boolean>

export interface DatabaseConfig {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
}

export interface PoolOptions {
  /** Most connections open at once. */
  readonly max: number
  /** Give up opening a connection after this long. */
  readonly connectTimeoutMs: number
  /** The server cancels a statement running longer than this (SQLSTATE 57014). */
  readonly statementTimeoutMs: number
  /**
   * The client gives up waiting for an answer after this long (a half-open connection); the
   * connection is then dropped. Kept above statementTimeoutMs so the server's own limit fires first.
   */
  readonly queryTimeoutMs: number
  /**
   * The server ends a session that sits inside an open transaction doing nothing for this long
   * (decision 0011 §4), so a stuck request cannot hold a project scope's locks or connection.
   */
  readonly idleInTransactionTimeoutMs: number
}

// Decision 0010 §10: one shared pool, at most 10 connections, statements limited to 5 s;
// decision 0011 §4: idle inside a transaction at most 10 s.
export const DEFAULT_POOL_OPTIONS: PoolOptions = {
  max: 10,
  connectTimeoutMs: 2000,
  statementTimeoutMs: 5000,
  queryTimeoutMs: 6000,
  idleInTransactionTimeoutMs: 10_000,
}

export interface Database {
  /** The shared pool every data access uses (injected into the stores). */
  readonly pool: pg.Pool
  readonly probe: DatabaseProbe
  readonly close: () => Promise<void>
}

/**
 * The application's one connection pool. The login and project stores call their functions
 * through it with plain parameterised queries; Kysely (@qualitek/db/query, İş 3b) runs on this
 * same pool, and project-scoped SQL only through runInProjectScope.
 */
export function createDatabase(
  config: DatabaseConfig,
  logger: Logger,
  options: PoolOptions = DEFAULT_POOL_OPTIONS,
): Database {
  const pool = new pg.Pool({
    ...config,
    max: options.max,
    connectionTimeoutMillis: options.connectTimeoutMs,
    statement_timeout: options.statementTimeoutMs,
    query_timeout: options.queryTimeoutMs,
    idle_in_transaction_session_timeout: options.idleInTransactionTimeoutMs,
    // TCP keep-alive lets the OS notice a peer that silently went away.
    keepAlive: true,
    idleTimeoutMillis: 10_000,
  })
  // Both listeners below must stay attached; only the client listener logs, so one dropped
  // connection is one line whether it was idle or checked out.
  // - The pool re-emits an idle client's 'error' on itself; an 'error' event without a listener
  //   ends the process, so the pool needs a listener even though it logs nothing (the same error
  //   has already reached the client listener).
  // - The pool listens only to idle clients. A connection that drops while checked out (a
  //   terminated backend, a lost socket) emits 'error' on its client alone: without the client
  //   listener the process would end. The query in flight fails on its own and its request
  //   answers 503; Kysely then discards the connection.
  // Only the error class is logged (decision 0010 §9).
  pool.on('error', () => undefined)
  pool.on('connect', (client) => {
    client.on('error', (error) => {
      logger.warn('database connection error', dbErrorContext(error))
    })
  })

  const probe: DatabaseProbe = async () => {
    try {
      await pool.query('SELECT 1')
      return true
    } catch (error) {
      logger.debug('database probe failed', dbErrorContext(error))
      return false
    }
  }

  return { pool, probe, close: () => pool.end() }
}
