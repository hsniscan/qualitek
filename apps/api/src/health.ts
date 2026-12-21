import type { DatabaseProbe } from './database.ts'
import { dbErrorContext } from './db-error.ts'
import type { Logger } from './logger.ts'

export interface HealthReport {
  readonly status: 'ok' | 'degraded'
  readonly api: 'up'
  readonly database: 'up' | 'unreachable'
  readonly checked_at: string
}

export interface HealthDeps {
  readonly probe: DatabaseProbe
  readonly probeTimeoutMs: number
  readonly logger: Logger
  readonly now: () => Date
}

/** Never rejects: any probe failure or timeout becomes `database: 'unreachable'`. */
export async function checkHealth(deps: HealthDeps): Promise<HealthReport> {
  const databaseUp = await probeWithTimeout(deps)
  return {
    status: databaseUp ? 'ok' : 'degraded',
    api: 'up',
    database: databaseUp ? 'up' : 'unreachable',
    checked_at: deps.now().toISOString(),
  }
}

async function probeWithTimeout({ probe, probeTimeoutMs, logger }: HealthDeps): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false)
    }, probeTimeoutMs)
  })
  try {
    return await Promise.race([probe(), timeout])
  } catch (error) {
    logger.debug('database probe rejected', dbErrorContext(error))
    return false
  } finally {
    clearTimeout(timer)
  }
}
