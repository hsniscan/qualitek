// The turns of projects as pg_locks shows them (decision 0018): who has one and who waits for it.
// Asked, never slept for: a test waits until the database says that somebody stands in the queue.
import { setTimeout as sleep } from 'node:timers/promises'
import type pg from 'pg'

/** When something that will never happen is given up; what a test asserts does not depend on it. */
const GIVE_UP_MS = 15_000

/** Returns the first answer that is not null; fails if there never is one. */
export async function eventually<T>(
  what: string,
  ask: () => Promise<T | null> | T | null,
): Promise<T> {
  const end = performance.now() + GIVE_UP_MS
  while (performance.now() < end) {
    const answer = await ask()
    if (answer !== null) return answer
    await sleep(2)
  }
  throw new Error(`never: ${what}`)
}

/** The one function of 0022 the application role may run: which key a project's turn has. */
export const TURN_FUNCTIONS: Readonly<Record<string, string>> = {
  app_project_lock_key: 'p_project_id uuid',
}

interface TurnRow {
  readonly pid: number
  readonly mode: string
  readonly granted: boolean
  /** The project the key belongs to, or the key itself when it is none of those asked for. */
  readonly project: string
}

const MODES: Readonly<Record<string, string>> = {
  ShareLock: 'shared',
  ExclusiveLock: 'exclusive',
}

/** Every advisory lock of this database, held or waited for. */
async function advisory(
  owner: pg.ClientBase,
  projectIds: readonly string[],
): Promise<readonly TurnRow[]> {
  const r = await owner.query<TurnRow>(
    `select l.pid, l.mode, l.granted, coalesce(p.id::text, k.key::text) as project
       from pg_locks l
       cross join lateral (select (l.classid::int8 << 32) | l.objid::int8 as key) k
       left join unnest($1::uuid[]) as p(id) on app_project_lock_key(p.id) = k.key
      where l.locktype = 'advisory'
        and l.database = (select oid from pg_database where datname = current_database())`,
    [projectIds],
  )
  return r.rows
}

/** What this connection has: the mode by project. A lock that is no turn shows its key. */
export const turnsOf = async (
  owner: pg.ClientBase,
  pid: number,
  projectIds: readonly string[],
): Promise<Readonly<Record<string, string>>> =>
  Object.fromEntries(
    (await advisory(owner, projectIds))
      .filter((row) => row.pid === pid && row.granted)
      .map((row) => [row.project, MODES[row.mode] ?? row.mode]),
  )

export interface QueueView {
  /** The connections that have the turn of the project. */
  readonly holding: ReadonlySet<number>
  /** Those that wait for it in the database. */
  readonly waiting: ReadonlySet<number>
}

/** One look at the queue of a project: who has the turn and who waits, of the same moment. */
export async function queueOf(owner: pg.ClientBase, projectId: string): Promise<QueueView> {
  const rows = (await advisory(owner, [projectId])).filter((row) => row.project === projectId)
  const pids = (granted: boolean): ReadonlySet<number> =>
    new Set(rows.filter((row) => row.granted === granted).map((row) => row.pid))
  return { holding: pids(true), waiting: pids(false) }
}

/** Returns what the queue looked like when it first was as asked; fails if it never is. */
export const untilQueue = (
  owner: pg.ClientBase,
  projectId: string,
  is: (view: QueueView) => boolean,
): Promise<QueueView> =>
  eventually('the queue of the project as expected', async () => {
    const view = await queueOf(owner, projectId)
    return is(view) ? view : null
  })
