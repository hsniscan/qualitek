import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { WroteRecord } from '../api/records-client.ts'
import { held, noticeOf, seenIn, undo } from '../grid/write/test-held.ts'
import { isDeleted, readOf } from '../grid/write/test-window.ts'
import { failure, PERSON, VIEW } from '../grid/write/test-writes.ts'
import { createRestoringRun, type RestoringRun } from './restoring-run.ts'

// The window of deleted records in made-up sequences (decision 0023, NK-3 §3): presses as they come, answers that are
// lost or refused, somebody else at the same records, the window closed and opened again, and "Undo" in between. What
// must hold whatever comes: nothing is done that was not pressed, nothing is said to be back that is not known to be,
// "Undo" takes what came back last, and nothing is deleted before they have said yes.
// `BIN_RUNS=2000` runs more of them, `BIN_SEED=7` begins at another one.

const RUNS = Number(process.env['BIN_RUNS'] ?? 60)
const FROM = Number(process.env['BIN_SEED'] ?? 1)
const RECORDS = ['r1', 'r2', 'r3'] as const

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state / 2_147_483_647
  }
}

async function runOf(seed: number, counts: Map<string, number>): Promise<void> {
  const roll = randomOf(seed * 7919)
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const one = await held({ day: 'D0' })
  const { server, store } = one
  server.rights.canDelete = true
  one.refresh()
  for (const id of RECORDS) server.remove(id)
  /** What "Undo" is about, the last one last; `isSure`: it is known to have come back. */
  let steps: {
    readonly record: string
    readonly isSure: boolean
    readonly request: string | undefined
  }[] = []
  /** By the id of a request: which record was pressed. One press, one id. */
  const requests = new Map<string, string>()
  let presses = 0
  let isBusy = false
  let run: RestoringRun | null = null
  const now = (): RestoringRun | null => run

  /** Of the window that is open: what the queue was told is back, or may be. */
  let toldHere = new Set<string>()

  const open = (): void => {
    toldHere = new Set()
    const mineTold = toldHere
    const known = store.restored
    const told: typeof known = (moved, asked) => {
      {
        // said once more of the same request, it stays where it stands
        const { record, operation, request } = moved
        const step = { record, isSure: operation !== null, request }
        const isThere = steps.some((other) => other.request === request)
        steps = isThere
          ? steps.map((other) => (other.request === request ? step : other))
          : [...steps, step]
      }
      count(moved.operation !== null ? 'back' : moved.row === null ? 'unsure' : 'there')
      mineTold.add(moved.record)
      known(moved, asked)
    }
    const notReturned: typeof store.notReturned = (moved, asked) => {
      steps = steps.filter(({ request }) => request !== moved.request)
      count('not back')
      store.notReturned(moved, asked)
    }
    const mine = createRestoringRun({
      ...{ store: { ...store, restored: told, notReturned }, view: VIEW },
      newId: () => crypto.randomUUID(),
      send: async (record, requestId): Promise<ApiResult<WroteRecord>> => {
        expect(requests.get(requestId) ?? record).toBe(record)
        requests.set(requestId, record)
        await new Promise((resolve) => setTimeout(resolve, roll() * 400))
        const luck = roll()
        if (luck < 0.1) return failure('network_error')
        if (luck < 0.18) return failure('service_busy')
        if (luck < 0.26) return failure('key_taken')
        if (luck < 0.3) return failure('person_changed')
        const asked = { requestId, person: PERSON, columns: VIEW.columns }
        const result = await server.bringBack('', '', record, asked)
        if (luck > 0.45) return result
        count('lost')
        return failure('network_error')
      },
      read: async (record) => {
        await new Promise((resolve) => setTimeout(resolve, roll() * 400))
        return roll() < 0.4 ? failure('network_error') : readOf(one, record)
      },
      onSession: () => Promise.resolve(),
      onReturned: () => {
        one.refresh()
      },
      onEnd: () => {
        if (run === mine) run = null
      },
    })
    run = mine
  }
  const undoNow = async (): Promise<void> => {
    const last = steps.at(-1)
    const before = server.moves.length
    undo(one)
    const { question } = seenIn(one)
    if (last === undefined) {
      expect([question, noticeOf(one)?.stayed?.code]).toEqual([null, 'none'])
      return
    }
    if (!last.isSure) {
      expect([question, noticeOf(one)?.stayed?.code]).toEqual([null, 'return_unsure'])
      steps = steps.slice(0, -1)
      return
    }
    expect(question?.record, 'nobody was asked').toBe(last.record)
    expect(server.moves).toHaveLength(before)
    const isYes = roll() < 0.7
    store.answer(question?.id ?? '', isYes)
    if (!isYes) return
    count('undone')
    steps = steps.slice(0, -1)
    await one.lastUndo().answer()
  }
  /** Whatever is on its way has ended. */
  const calm = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(120_000)
    isBusy = false
  }

  for (let step = 0; step < 40; step += 1) {
    const luck = roll()
    const record = RECORDS[Math.floor(roll() * RECORDS.length)] ?? 'r1'
    if (luck < 0.45) {
      if (now() === null) open()
      const before = now()?.seen().stages.get(record)
      now()?.press({ id: record, key: record })
      const after = now()?.seen().stages.get(record)
      if (after?.is === 'sent' && before?.is !== 'sent') {
        // Asked again where nobody knew, it is the same request.
        if (before?.is !== 'unknown') presses += 1
        isBusy = true
        count('pressed')
      }
    } else if (luck < 0.7) await vi.advanceTimersByTimeAsync(roll() * 2_000)
    else if (luck < 0.78) {
      if (isDeleted(one, record)) server.backByOther(record)
      else server.remove(record)
      count('somebody else')
    } else if (luck < 0.86) {
      const leaves = roll() < 0.5
      if (leaves) now()?.leave()
      else now()?.close()
      if (leaves) run = null
    } else {
      // The window lies over the table: "Undo" is pressed when it is gone.
      await calm()
      now()?.close()
      expect(now()).toBeNull()
      await undoNow()
    }
  }
  await calm()
  const stages = now()?.seen().stages ?? new Map<string, never>()
  for (const [id, { is }] of stages) {
    expect(is, id).not.toBe('sent')
    if (is === 'back') expect(toldHere.has(id), `${id} is said to be back`).toBe(true)
  }
  now()?.close()
  expect(isBusy).toBe(false)
  expect(requests.size).toBeLessThanOrEqual(presses)
  while (steps.length > 0) {
    const before = steps.length
    await undoNow()
    if (steps.length === before) await vi.advanceTimersByTimeAsync(1)
  }
}

it('whatever comes, nothing is done unasked and nothing is said that is not known', async () => {
  const counts = new Map<string, number>()
  for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
    await runOf(seed, counts).catch((error: unknown) => {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    })
  }
  if (RUNS < 60) return
  for (const name of ['pressed', 'back', 'unsure', 'lost', 'undone', 'somebody else'])
    expect(counts.get(name) ?? 0, name).toBeGreaterThan(20)
}, 600_000)
