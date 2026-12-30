// Two real connections, one lock: what came first holds it, what came second waits for it, and then
// the first one ends. Used by the races of deleting a project and of the demo project (decision 0026).
import type pg from 'pg'
import { runInProjectScope } from '../../src/scope.ts'
import { gate } from './lock-paths.ts'
import type { Gate, Lane } from './lock-paths.ts'
import { untilWaiting } from './membership.ts'
import type { Firm } from './membership.ts'

/** Runs in one transaction of the lane and stays open at the gate, once its work is done. */
export type Act = (lane: Lane, hold: () => Promise<void>) => Promise<unknown>

export const call =
  (work: (client: pg.ClientBase) => Promise<unknown>): Act =>
  (lane, hold) =>
    lane.kysely.transaction().execute(async () => {
      const answer = await work(lane.client)
      await hold()
      return answer
    })

/** Inside the scope of the project, as a route of it; 'no access' when none opens. */
export const inScope =
  (
    at: Firm,
    lock: { readonly projectLock?: 'share' },
    work: (client: pg.ClientBase, definition: string | null) => Promise<unknown>,
  ): Act =>
  async (lane, hold) => {
    const { token, id } = at.boss
    const request = {
      tokenHash: token,
      userId: id,
      projectId: at.projectId,
      mode: 'write',
    } as const
    const done = await runInProjectScope(
      lane.kysely,
      { ...request, ...lock },
      async (_tx, scope) => {
        const answer = await work(lane.client, scope.locked?.definitionVersionId ?? null)
        await hold()
        return answer
      },
      { limitMs: 60_000, queueAfterMs: 0 },
    )
    return done === null ? 'no access' : done.value
  }

const nothing = (): Promise<void> => Promise.resolve()

/** `first` has done its work and is open; `second` waits for a lock it holds; then `first` ends. */
export async function raceOn(
  owner: pg.ClientBase,
  lanes: readonly [Lane, Lane],
  first: Act,
  second: Act,
): Promise<readonly [unknown, unknown]> {
  const [one, two] = lanes
  const [ready, end]: readonly [Gate, Gate] = [gate(), gate()]
  const before = first(one, async () => {
    ready.open()
    await end.opened
  })
  try {
    // Also ends when `first` fails before it is ready.
    await Promise.race([ready.opened, before])
    const after = second(two, nothing)
    try {
      await untilWaiting(owner, two.pid)
    } finally {
      end.open()
    }
    return [await before, await after]
  } finally {
    end.open()
  }
}
