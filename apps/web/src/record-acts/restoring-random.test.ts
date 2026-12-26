import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { held, noticeOf, saved, seenIn, undo } from '../grid/write/test-held.ts'
import { isDeleted, readOf } from '../grid/write/test-window.ts'
import { failure, PERSON, VIEW } from '../grid/write/test-writes.ts'
import { createRestoringRun, type RestoringRun } from './restoring-run.ts'
import { createWay, randomOf } from './test-way.ts'

// The window of deleted records in made-up sequences (decision 0023, NK-3 §3): presses as they come, answers that are
// lost or refused, requests that are done long after they were given up, somebody else at the same records, the window
// closed and opened again, and "Undo" in between. What must hold whatever comes: nothing is done that was not pressed,
// nothing is said to be back that is not known to be, "Undo" takes what came back last, nothing is deleted before they
// have said yes; and the cell they wrote before all that is not undone before "Undo" has come by every record that the
// server has brought back for them, or brings back later.
// `BIN_RUNS=2000` runs more of them, `BIN_SEED=7` begins at another one.

const RUNS = Number(process.env['BIN_RUNS'] ?? 200)
const FROM = Number(process.env['BIN_SEED'] ?? 1)
const RECORDS = ['r1', 'r2', 'r3'] as const
/** In it they have written before the window was opened. */
const OLDER = 'r4'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

interface Step {
  readonly record: string
  /** It is known to have come back, and by which operation. */
  readonly isSure: boolean
  readonly request: string | undefined
}

async function runOf(seed: number, counts: Map<string, number>): Promise<void> {
  const roll = randomOf(seed * 7919)
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const one = await held({ day: 'D0' })
  const { server, store } = one
  server.rights.canDelete = true
  server.records.set(OLDER, { version: 1, fields: { no: OLDER, day: 'D0' } })
  one.refresh()
  await saved(one, OLDER, 'day', 'D1')
  for (const id of RECORDS) server.remove(id)
  /** What "Undo" is about, the last one last. */
  let steps: readonly Step[] = []
  /** By the id of a request: which record was pressed. One press, one id. */
  const requests = new Map<string, string>()
  let presses = 0
  let run: RestoringRun | null = null
  const now = (): RestoringRun | null => run
  /** Requests "Undo" has come by: they were asked about it, or told that nobody knows. */
  const met = new Set<string>()
  /** Null: the older cell is as they wrote it. Else what had been asked for until it was undone. */
  let askedBefore: ReadonlySet<string> | null = null
  const isOlderUndone = (): boolean => askedBefore !== null
  const checkOlder = (): void => {
    for (const id of askedBefore ?? [])
      expect(met.has(id) || !way.done.has(id), `${requests.get(id) ?? ''} came back unseen`).toBe(
        true,
      )
  }
  /** Of each request what the queue was told last. */
  const lastTold = new Map<string, string>()
  const way = createWay({
    ...{ roll, count, refusal: 'key_taken', moves: () => server.moves.length },
    onLate: (requestId) => {
      count('late')
      if (lastTold.get(requestId) === 'in_bin') count('late, after it was seen in the bin')
      checkOlder()
    },
  })

  /** Of the window that is open: what the queue was told is back, or may be. */
  let toldHere = new Set<string>()

  const open = (): void => {
    toldHere = new Set()
    const mineTold = toldHere
    const restored: typeof store.restored = (moved, asked) => {
      // said once more of the same request, it stays where it stands
      const { record, operation, request = '', found } = moved
      const step = { record, isSure: operation !== null, request }
      const isThere = steps.some((other) => other.request === request)
      steps = isThere
        ? steps.map((other) => (other.request === request ? step : other))
        : [...steps, step]
      const what = moved.row === null ? (found ?? 'unsure') : 'there'
      count(operation === null ? what : 'back')
      lastTold.set(request, operation === null ? what : 'back')
      mineTold.add(record)
      store.restored(moved, asked)
    }
    const notReturned: typeof store.notReturned = (moved, asked) => {
      steps = steps.filter(({ request }) => request !== moved.request)
      count('not back')
      store.notReturned(moved, asked)
    }
    run = createRestoringRun({
      ...{ store: { ...store, restored, notReturned }, view: VIEW },
      newId: () => crypto.randomUUID(),
      send: (record, requestId) => {
        expect(requests.get(requestId) ?? record).toBe(record)
        requests.set(requestId, record)
        const asked = { requestId, person: PERSON, columns: VIEW.columns }
        return way.send(requestId, () => server.bringBack('', '', record, asked))
      },
      read: async (record) => {
        await way.wait(roll() * (roll() < 0.1 ? 20_000 : 400))
        return roll() < 0.3 ? failure('network_error') : readOf(one, record)
      },
      onSession: () => Promise.resolve(),
      onReturned: () => {
        one.refresh()
      },
      onEnd: () => {
        run = null
      },
    })
  }
  const undoNow = async (): Promise<void> => {
    const last = steps.at(-1)
    const before = server.moves.length
    undo(one)
    const { question } = seenIn(one)
    if (last === undefined) {
      expect(question).toBeNull()
      if (askedBefore !== null) {
        expect(noticeOf(one)?.stayed?.code).toBe('none')
        return
      }
      expect(one.lastUndo().record?.id).toBe(OLDER)
      askedBefore = new Set(requests.keys())
      checkOlder()
      await one.lastUndo().answer()
      return
    }
    if (!last.isSure) {
      expect(question).toBeNull()
      expect(['return_unsure', 'back_unanswered']).toContain(noticeOf(one)?.stayed?.code)
      met.add(last.request ?? '')
      steps = steps.slice(0, -1)
      return
    }
    expect(question?.record, 'nobody was asked').toBe(last.record)
    expect(server.moves).toHaveLength(before)
    const isYes = roll() < 0.7
    store.answer(question?.id ?? '', isYes)
    if (!isYes) return
    count('undone')
    met.add(last.request ?? '')
    steps = steps.slice(0, -1)
    await one.lastUndo().answer()
  }
  /** Whatever is on its way has ended. */
  const calm = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(240_000)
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
        count('pressed')
      }
    } else if (luck < 0.7) await vi.advanceTimersByTimeAsync(roll() * 4_000)
    else if (luck < 0.76) {
      if (isDeleted(one, record)) server.backByOther(record)
      else server.remove(record)
      count('somebody else')
    } else if (luck < 0.84) {
      if ([...(now()?.seen().stages.values() ?? [])].some(({ is }) => is === 'sent'))
        count('closed on the way')
      if (roll() < 0.5) now()?.leave()
      else now()?.close()
      expect(now()).toBeNull()
    } else {
      // The window lies over the table: "Undo" is pressed when it is gone, and not always after all has ended.
      if (roll() < 0.6) await calm()
      now()?.close()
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
  expect(requests.size).toBeLessThanOrEqual(presses)
  for (let left = 200; !isOlderUndone() && left > 0; left -= 1) await undoNow()
  expect(isOlderUndone()).toBe(true)
  checkOlder()
}

it('whatever comes, nothing is done unasked and nothing is said that is not known', async () => {
  const counts = new Map<string, number>()
  for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
    await runOf(seed, counts).catch((error: unknown) => {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    })
  }
  if (RUNS < 200) return
  for (const name of [
    ...['pressed', 'back', 'unsure', 'in_bin', 'under_way', 'not back', 'lost', 'undone'],
    ...['late', 'late, after it was seen in the bin', 'somebody else', 'closed on the way'],
  ])
    expect(counts.get(name) ?? 0, name).toBeGreaterThan(name.includes('seen') ? 5 : 20)
}, 600_000)
