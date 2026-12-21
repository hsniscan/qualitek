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
}

// Decision 0010 §10: one shared pool, at most 10 connections, statements limited to 5 s.
export const DEFAULT_POOL_OPTIONS: PoolOptions = {
  max: 10,
  connectTimeoutMs: 2000,
  statementTimeoutMs: 5000,
  queryTimeoutMs: 6000,
}

export interface Database {
  /** The shared pool every data access uses (injected into the stores). */
  readonly pool: pg.Pool
  readonly probe: DatabaseProbe
  readonly close: () => Promise<void>
}

/**
 * The application's one connection pool. Login (İş 3a) calls the functions of 0007_auth.sql
 * through it with plain parameterised queries; Kysely arrives with İş 3b (decision 0010), on this
 * same pool.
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
    // TCP keep-alive lets the OS notice a peer that silently went away.
    keepAlive: true,
    idleTimeoutMillis: 10_000,
  })
  // An idle client losing its connection emits 'error'; unhandled, it would crash the process.
  // Only the error class is logged (decision 0010 §9).
  pool.on('error', (error) => {
    logger.warn('database pool error', dbErrorContext(error))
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
