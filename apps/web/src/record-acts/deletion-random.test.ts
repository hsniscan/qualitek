import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { held, noticeOf, redo, saved, seenIn, undo } from '../grid/write/test-held.ts'
import { isDeleted, readOf } from '../grid/write/test-window.ts'
import { failure, PERSON, rowOfFields, VIEW } from '../grid/write/test-writes.ts'
import { createDeletionRun, type DeletionRun } from './deletion-run.ts'
import { createWay, randomOf } from './test-way.ts'

// The question whether a record is to be deleted, in made-up sequences like those of restoring-random.test.ts (decision
// 0023, NK-3 §2): one after the other, with answers that are lost, refused or late, somebody else at the same records,
// the page left, and "Undo" in between. The cell they wrote before all that is not undone before "Undo" has come by
// every record that the server has deleted for them, or deletes later.
// `BIN_RUNS=2000` runs more of them, `BIN_SEED=7` begins at another one.

const RUNS = Number(process.env['BIN_RUNS'] ?? 200)
const FROM = Number(process.env['BIN_SEED'] ?? 1)
const RECORDS = ['r1', 'r2', 'r3'] as const
/** In it they have written before anything was deleted. */
const OLDER = 'r4'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

interface Step {
  readonly record: string
  readonly isSure: boolean
  /** They have left the page, and it will still be told what came of it. */
  readonly isComing: boolean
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
  /** What "Undo" is about, the last one last. */
  let steps: readonly Step[] = []
  /** By the id of a request: which record they said yes to. */
  const requests = new Map<string, string>()
  /** Something was undone since the last of them was told: that can be done again. */
  let isUndone = false
  /** Requests "Undo" has come by. */
  const met = new Set<string>()
  /** Null: the older cell is as they wrote it. Else what had been asked for until it was undone. */
  let askedBefore: ReadonlySet<string> | null = null
  const isOlderUndone = (): boolean => askedBefore !== null
  const lastTold = new Map<string, string>()
  const checkOlder = (): void => {
    for (const id of askedBefore ?? [])
      expect(met.has(id) || !way.done.has(id), `${requests.get(id) ?? ''} went unseen`).toBe(true)
  }
  const way = createWay({
    ...{ roll, count, refusal: 'record_linked', moves: () => server.moves.length },
    onLate: (requestId) => {
      count('late')
      if (lastTold.get(requestId) === 'there') count('late, after it was seen where it was')
      checkOlder()
    },
  })
  const without = (request: string | undefined): void => {
    steps = steps.filter((other) => other.request !== request)
  }
  const removed: typeof store.removed = (moved, asked) => {
    const { record, operation, request = '', found } = moved
    const step = { record, isSure: operation !== null, isComing: found === 'under_way', request }
    const isThere = steps.some((other) => other.request === request)
    steps = isThere
      ? steps.map((other) => (other.request === request ? step : other))
      : [...steps, step]
    if (!isThere) isUndone = false
    const what = operation === null ? (found ?? 'unsure') : 'deleted'
    count(what)
    lastTold.set(request, what)
    store.removed(moved, asked)
  }
  const notRemoved: typeof store.notRemoved = (moved, asked) => {
    without(moved.request)
    count('not deleted')
    store.notRemoved(moved, asked)
  }
  const foundDeleted: typeof store.foundDeleted = (record, asked) => {
    without(asked?.request)
    store.foundDeleted(record, asked)
  }

  let run: DeletionRun | null = null
  const now = (): DeletionRun | null => run
  const ask = (record: string): void => {
    const known = server.records.get(record)
    if (known === undefined || known.isDeleted === true) return
    const row = rowOfFields(record, known.version, known.fields)
    const mine = createDeletionRun({
      ...{ store: { ...store, removed, notRemoved, foundDeleted }, view: VIEW },
      ...{ row: { ...row, key: record }, rowNow: () => ({ ...row, key: record }) },
      newId: () => crypto.randomUUID(),
      send: ({ requestId, version }) => {
        requests.set(requestId, record)
        const asked = { requestId, person: PERSON, columns: VIEW.columns, version }
        return way.send(requestId, () => server.erase('', '', record, asked))
      },
      read: async () => {
        await way.wait(roll() * (roll() < 0.1 ? 20_000 : 400))
        return roll() < 0.3 ? failure('network_error') : readOf(one, record)
      },
      onSession: () => Promise.resolve(),
      onEnd: () => {
        if (run === mine) run = null
      },
    })
    run = mine
  }
  const undoNow = async (): Promise<void> => {
    const last = steps.at(-1)
    const before = one.undos.length
    undo(one)
    // to bring a record back nobody is asked
    expect(seenIn(one).question).toBeNull()
    if (last === undefined && askedBefore !== null) {
      expect(noticeOf(one)?.stayed?.code).toBe('none')
      return
    }
    if (last?.isComing === true) {
      const presses = isUndone ? [undo] : [undo, redo]
      for (const press of [undo, ...presses, undo]) {
        press(one)
        expect(seenIn(one)).toMatchObject({ question: null, now: null, canUndo: true })
        expect(noticeOf(one)).toMatchObject({ record: last.record, stayed: { code: 'deleting' } })
      }
      expect(one.undos).toHaveLength(before)
      count('pressed on the way')
      return
    }
    if (last?.isSure === false) {
      expect(['deletion_unsure', 'gone_before']).toContain(noticeOf(one)?.stayed?.code)
      expect(one.undos).toHaveLength(before)
    } else {
      expect(one.lastUndo().record?.id).toBe(last?.record ?? OLDER)
      await one.lastUndo().answer()
      isUndone = true
    }
    if (last === undefined) askedBefore = new Set(requests.keys())
    else met.add(last.request ?? '')
    steps = steps.slice(0, -1)
    checkOlder()
  }

  for (let step = 0; step < 40; step += 1) {
    const luck = roll()
    const record = RECORDS[Math.floor(roll() * RECORDS.length)] ?? 'r1'
    if (luck < 0.45) {
      if (now() === null) ask(record)
      await vi.advanceTimersByTimeAsync(1_000)
      now()?.confirm()
      count('pressed')
    } else if (luck < 0.65) await vi.advanceTimersByTimeAsync(roll() * 4_000)
    else if (luck < 0.75) {
      if (isDeleted(one, record)) server.backByOther(record)
      else server.remove(record)
    } else if (luck < 0.87) {
      if (roll() < 0.4) now()?.leave()
      else now()?.close()
      // after "leave" the page is another one, and what was on its way goes on
      if (now()?.seen().stage.is === 'sent' && roll() < 0.4) {
        now()?.leave()
        run = null
      }
    } else if (now()?.seen().stage.is !== 'sent') {
      now()?.close()
      await undoNow()
    }
  }
  now()?.leave()
  await vi.advanceTimersByTimeAsync(240_000)
  // whatever came or did not, nothing is on its way for ever
  expect(steps.filter(({ isComing }) => isComing)).toEqual([])
  for (let left = 200; !isOlderUndone() && left > 0; left -= 1) await undoNow()
  expect(isOlderUndone()).toBe(true)
  checkOlder()
}

it('whatever comes, "Undo" does not go past a record that is deleted, or may still be', async () => {
  const counts = new Map<string, number>()
  for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
    await runOf(seed, counts).catch((error: unknown) => {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    })
  }
  if (RUNS < 200) return
  for (const name of [
    ...[
      'pressed',
      'pressed on the way',
      'deleted',
      'unsure',
      'there',
      'gone',
      'not deleted',
      'lost',
      'late',
    ],
    'late, after it was seen where it was',
  ])
    expect(counts.get(name) ?? 0, `${name} in ${JSON.stringify([...counts])}`).toBeGreaterThan(5)
}, 600_000)
