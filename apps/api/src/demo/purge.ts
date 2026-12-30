// Removes deleted demo projects for good (decision 0026 §4.1). The database chooses the project and
// refuses to touch any other (0038); this only asks it again and again, one connection at a time.
import type pg from 'pg'
import { dbErrorContext } from '../db-error.ts'
import type { Logger } from '../logger.ts'

export interface PurgeStep {
  readonly outcome: 'more' | 'purged' | 'idle'
  readonly projectId: string | null
  /** Demo projects still there 30 minutes after their deletion. */
  readonly late: number
}

export interface PurgeOptions {
  readonly everyMs: number
  /** Between two steps, so the requests of people go first. */
  readonly pauseMs: number
  /** After so many errors the rest waits for the next round. */
  readonly maxFailures: number
}

export const DEFAULT_PURGE_OPTIONS: PurgeOptions = {
  everyMs: 60_000,
  pauseMs: 50,
  maxFailures: 10,
}

interface StepRow {
  readonly outcome: PurgeStep['outcome']
  readonly project_id: string | null
  readonly late: number
}

export const createPgPurgeStep =
  (pool: pg.Pool): (() => Promise<PurgeStep>) =>
  async () => {
    const { rows } = await pool.query<StepRow>('select * from app_project_purge_step()')
    const row = rows[0]
    if (row === undefined) throw new Error('app_project_purge_step: no row')
    return { outcome: row.outcome, projectId: row.project_id, late: row.late }
  }

/** Starts the rounds, the first one after `everyMs`; two never overlap. The answer stops them. */
export function startDemoPurge(
  step: () => Promise<PurgeStep>,
  logger: Logger,
  options: PurgeOptions = DEFAULT_PURGE_OPTIONS,
): () => void {
  const stopped = new AbortController()
  const isStopped = (): boolean => stopped.signal.aborted
  const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      if (isStopped()) {
        resolve()
        return
      }
      const done = (): void => {
        clearTimeout(timer)
        stopped.signal.removeEventListener('abort', done)
        resolve()
      }
      const timer = setTimeout(done, ms)
      stopped.signal.addEventListener('abort', done)
    })

  const round = async (): Promise<void> => {
    let failures = 0
    let late = 0
    while (!isStopped()) {
      try {
        const done = await step()
        late = done.late
        if (done.outcome === 'purged') {
          logger.info('demo project purged', { projectId: done.projectId })
        }
        if (done.outcome === 'idle') break
      } catch (error) {
        if (isStopped()) return
        // The step was undone. The next one may take another project.
        logger.error('demo project purge step failed', dbErrorContext(error))
        failures += 1
        if (failures >= options.maxFailures) {
          logger.error('demo project purge gave up until the next round', { failures })
          break
        }
      }
      await wait(options.pauseMs)
    }
    if (late > 0) logger.error('deleted demo projects are still there', { late })
  }

  const run = async (): Promise<void> => {
    for (;;) {
      await wait(options.everyMs)
      if (isStopped()) return
      await round()
    }
  }
  void run()
  return () => {
    stopped.abort()
  }
}
