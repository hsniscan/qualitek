import pg from 'pg'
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

export interface PgProbe {
  readonly probe: DatabaseProbe
  readonly close: () => Promise<void>
}

export interface ProbeTimeouts {
  /** Give up opening a connection after this long. */
  readonly connectTimeoutMs: number
  /** Give up waiting for the answer to SELECT 1 after this long; the connection is then dropped. */
  readonly queryTimeoutMs: number
}

// Both stay below the health check's own timeout (main.ts), so the probe settles first.
export const DEFAULT_PROBE_TIMEOUTS: ProbeTimeouts = {
  connectTimeoutMs: 2000,
  queryTimeoutMs: 2000,
}

/**
 * A health probe over a one-connection pool. The real data-access layer (Kysely) arrives with the
 * first query code (İş 3, decision 0008); this only answers "does the database respond to SELECT 1".
 */
export function createPgProbe(
  config: DatabaseConfig,
  logger: Logger,
  timeouts: ProbeTimeouts = DEFAULT_PROBE_TIMEOUTS,
): PgProbe {
  const pool = new pg.Pool({
    ...config,
    max: 1,
    connectionTimeoutMillis: timeouts.connectTimeoutMs,
    // A query that never gets an answer (half-open connection) fails instead of holding the
    // pool's only client forever; pool.query then discards that client.
    query_timeout: timeouts.queryTimeoutMs,
    // TCP keep-alive lets the OS notice a peer that silently went away.
    keepAlive: true,
    idleTimeoutMillis: 10_000,
  })
  // An idle client losing its connection emits 'error'; unhandled, it would crash the process.
  pool.on('error', (error) => {
    logger.warn('database pool error', { error: error.message })
  })

  const probe: DatabaseProbe = async () => {
    try {
      await pool.query('SELECT 1')
      return true
    } catch (error) {
      logger.debug('database probe failed', { error: errorMessage(error) })
      return false
    }
  }

  return { probe, close: () => pool.end() }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
