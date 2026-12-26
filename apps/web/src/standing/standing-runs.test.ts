import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HOLD_MS } from '../ui/hold.ts'
import { OPEN_MS, type StandingClient } from './standing-run.ts'
import { createStandingRuns } from './standing-runs.ts'

// The runs of all the tables somebody has looked at (decision 0030, section 5).

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('tells only the project it has written into, and is one for each table', async () => {
  const client: StandingClient = {
    countFills: () =>
      Promise.resolve({
        ...{
          ok: true,
          data: { types: [{ type: 'lift', changes: 3, kept: 0, used: [] }], seen: 's' },
        },
      }),
    applyFills: () =>
      Promise.resolve({
        ...{ ok: true, data: { operationId: 'op-1', types: [{ type: 'lift', changed: 3 }] } },
      }),
    revertOperation: () => Promise.reject(new Error('not asked for')),
  }
  const runs = createStandingRuns(client)
  let told = 0
  runs.subscribe(() => (told += 1))
  const run = runs.of('tower', 'lift_rule', 'ann')
  expect(runs.of('tower', 'lift_rule', 'ann')).toBe(run)
  expect(runs.of('bridge', 'lift_rule', 'ann')).not.toBe(run)
  run.enter(() => undefined)
  await vi.advanceTimersByTimeAsync(OPEN_MS + HOLD_MS)
  run.apply()
  await vi.advanceTimersByTimeAsync(0)
  expect([told, runs.writes('tower'), runs.writes('bridge')]).toEqual([1, 1, 0])
})
