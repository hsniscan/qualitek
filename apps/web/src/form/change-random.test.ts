import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ReadRecord } from '../api/records-client.ts'
import { valueAt, type SpotValue } from '../grid/write/cell-spot.ts'
import { held, noticeOf, redo, saved, seenIn, undo } from '../grid/write/test-held.ts'
import { readOf } from '../grid/write/test-window.ts'
import { failure, isPlace, PERSON, SPOTS, VIEW, type SpotName } from '../grid/write/test-writes.ts'
import { createWay, randomOf } from '../record-acts/test-way.ts'
import { createChangeRun, type ChangeRun } from './change-run.ts'

// Records that are changed in a window, in made-up sequences like those of deletion-random.test.ts (decision 0023, NK-3
// §4): answers are lost, refused or late, somebody else writes into the same records and deletes them, the person types
// on and presses again, closes the window or leaves the page, and presses "Undo" in between.
// `BIN_RUNS=2000` runs more of them, `BIN_SEED=7` begins at another one.

const RUNS = Number(process.env['BIN_RUNS'] ?? 200)
const FROM = Number(process.env['BIN_SEED'] ?? 1)
const RECORDS = ['r1', 'r2', 'r3'] as const
/** In it they have written before anything was changed in a window. */
const OLDER = 'r4'
const CELLS = ['day', 'size', 'material'] as const

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

type Cells = Partial<Record<SpotName, string>>
interface Step {
  readonly record: string
  readonly isSure: boolean
  readonly isComing: boolean
  readonly request: string
}
const at = (record: ReadRecord, spot: SpotName): unknown =>
  valueAt(record.values, SPOTS[spot]) ?? null

async function runOf(seed: number, counts: Map<string, number>): Promise<void> {
  const roll = randomOf(seed * 7919)
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const one = await held({ day: 'D0', material: 'M0' })
  const { server, store } = one
  server.records.set(OLDER, { version: 1, fields: { no: OLDER, day: 'D0' } })
  one.refresh()
  await saved(one, OLDER, 'day', 'D1')

  let steps: readonly Step[] = []
  let isUndone = false
  /** Requests "Undo" has come by, and those of which it was said that nothing was written. */
  const [met, denied] = [new Set<string>(), new Set<string>()]
  const requests = new Map<string, string>()
  let askedBefore: ReadonlySet<string> | null = null
  const check = (): void => {
    for (const id of askedBefore ?? [])
      expect(met.has(id) || !way.done.has(id), `${id} went unseen`).toBe(true)
    for (const id of denied) expect(way.done.has(id), `${id} was written all the same`).toBe(false)
  }
  const way = createWay({
    ...{ roll, count, refusal: 'validation_failed' },
    moves: () => server.commits.filter(({ by }) => by === PERSON).length,
    onLate: () => {
      count('late')
      check()
    },
  })
  const without = (request = ''): void => {
    steps = steps.filter((other) => other.request !== request)
  }
  const changed: typeof store.changed = (moved, asked) => {
    const { record, request = '', became } = moved
    count(became.is)
    if (became.is === 'not_changed' || (became.is === 'written' && became.operation === null)) {
      if (became.is === 'not_changed' && request !== '') denied.add(request)
      without(request)
    } else {
      const [isSure, isComing] = [became.is === 'written', became.is === 'under_way']
      const step = { record, isSure, isComing, request }
      const isThere = steps.some((other) => other.request === request)
      steps = isThere
        ? steps.map((other) => (other.request === request ? step : other))
        : [...steps, step]
      if (!isThere) isUndone = false
    }
    store.changed(moved, asked)
  }
  const foundDeleted: typeof store.foundDeleted = (record, asked) => {
    without(asked?.request)
    count('found deleted')
    store.foundDeleted(record, asked)
  }

  let run: ChangeRun | null = null
  let typed: Cells = {}
  /** All that was typed into the window that is open. */
  let typedHere = new Set<string>()
  const now = (): ChangeRun | null => run
  /** What stood in the window when they pressed is what is written over, and nothing else. */
  const seenBy = new Map<string, ReadRecord>()
  const inside =
    (cells: Cells) =>
    (record: ReadRecord): readonly SpotValue[] =>
      (Object.entries(cells) as [SpotName, string][])
        .filter(([spot, value]) => at(record, spot) !== value)
        .map(([spot, value]) => ({ spot: SPOTS[spot], value }))
  const open = (record: string): void => {
    typed = {}
    typedHere = new Set()
    const mine: ChangeRun = createChangeRun({
      ...{ store: { ...store, changed, foundDeleted }, view: () => VIEW, record, name: record },
      send: (asked) => {
        const { requestId } = asked
        requests.set(requestId, record)
        const shown = mine.seen().record
        if (shown !== null && !seenBy.has(requestId)) seenBy.set(requestId, shown)
        const body = { ...asked, person: PERSON, columns: VIEW.columns }
        return way.send(requestId, () => server.update('', '', record, body))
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
  /** Of nothing they are told that it is news that they have written themselves. */
  const checkNews = (): void => {
    const { record, was } = now()?.seen() ?? {}
    if (record == null || was == null) return
    for (const spot of CELLS) {
      if (at(record, spot) === at(was, spot)) continue
      // One that was given up with the window before may be done as late as now: that nobody can say.
      expect(
        typedHere.has(String(at(record, spot))),
        `${spot} of ${record.id} is told as news`,
      ).toBe(false)
      count('news')
    }
  }
  const undoNow = async (): Promise<void> => {
    const last = steps.at(-1)
    const before = one.undos.length
    undo(one)
    expect(seenIn(one).question).toBeNull()
    if (last === undefined && askedBefore !== null) {
      expect(noticeOf(one)?.stayed?.code).toBe('none')
      return
    }
    if (last?.isComing === true) {
      for (const press of [undo, ...(isUndone ? [] : [redo]), undo]) {
        press(one)
        expect(seenIn(one)).toMatchObject({ now: null, canUndo: true })
        expect(noticeOf(one)).toMatchObject({ record: last.record, stayed: { code: 'changing' } })
      }
      expect(one.undos).toHaveLength(before)
      count('pressed on the way')
      return
    }
    if (last?.isSure === false) {
      expect(noticeOf(one)?.stayed?.code).toBe('change_unsure')
      expect(one.undos).toHaveLength(before)
    } else {
      expect(one.lastUndo().record?.id).toBe(last?.record ?? OLDER)
      await one.lastUndo().answer()
      isUndone = true
      count('undone')
    }
    if (last === undefined) askedBefore = new Set(requests.keys())
    else met.add(last.request)
    steps = steps.slice(0, -1)
    check()
  }

  let serial = 0
  for (let step = 0; step < 40; step += 1) {
    const luck = roll()
    const record = RECORDS[Math.floor(roll() * RECORDS.length)] ?? 'r1'
    if (luck < 0.5) {
      if (now() === null && server.records.get(record)?.isDeleted !== true) open(record)
      await vi.advanceTimersByTimeAsync(1_000)
      const cell = CELLS[Math.floor(roll() * CELLS.length)] ?? 'day'
      const value = `v${String((serial += 1))}`
      typed = { ...typed, [cell]: value }
      typedHere.add(value)
      now()?.typed(true, inside(typed))
      checkNews()
      if (now()?.take() === true) void now()?.save(inside(typed))
      count('pressed')
    } else if (luck < 0.65) await vi.advanceTimersByTimeAsync(roll() * 4_000)
    else if (luck < 0.76) {
      if (roll() < 0.15) server.remove(record)
      else {
        const cell = CELLS[Math.floor(roll() * CELLS.length)] ?? 'day'
        server.byOther(record, { [cell]: `o${String((serial += 1))}` })
      }
    } else if (luck < 0.88) {
      if (roll() < 0.4) {
        now()?.leave()
        run = null
      } else now()?.close()
    } else if (now()?.seen().stage !== 'sent') {
      now()?.close()
      await undoNow()
    }
    checkNews()
    // The rights or the definition change under it (decision 0031, section 6).
    if (roll() < 0.1 && now() !== null) {
      now()?.renew(false)
      count('renewed')
      if (roll() < 0.5) await vi.advanceTimersByTimeAsync(roll() * 1_000)
      checkNews()
    }
  }
  now()?.leave()
  await vi.advanceTimersByTimeAsync(300_000)
  // whatever came or did not, nothing is on its way for ever
  expect(steps.filter(({ isComing }) => isComing)).toEqual([])
  const isOlderUndone = (): boolean => askedBefore !== null
  for (let left = 200; !isOlderUndone() && left > 0; left -= 1) await undoNow()
  expect(isOlderUndone()).toBe(true)
  check()
  // Nothing of theirs was written over that the window did not show.
  for (const { record, before, by, spot, value } of server.commits) {
    if (by !== PERSON || record === OLDER || isPlace(spot)) continue
    const shown = [...seenBy.values()].some(
      (seen) => seen.id === record && at(seen, spot) === before,
    )
    expect(shown, `${value ?? ''} over ${before ?? ''} in ${record}`).toBe(true)
  }
}

it('whatever comes, nothing is written unseen, denied and done, or gone past by "Undo"', async () => {
  const counts = new Map<string, number>()
  for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
    await runOf(seed, counts).catch((error: unknown) => {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    })
  }
  if (RUNS < 200) return
  for (const name of [
    ...['pressed', 'pressed on the way', 'written', 'unsure', 'under_way', 'not_changed'],
    ...['found deleted', 'lost', 'late', 'news', 'undone', 'renewed'],
  ])
    expect(counts.get(name) ?? 0, `${name} in ${JSON.stringify([...counts])}`).toBeGreaterThan(5)
}, 600_000)
