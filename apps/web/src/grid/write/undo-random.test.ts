import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import {
  createClock,
  createServer,
  failure,
  PERSON,
  rig,
  settled,
  SPOTS,
  storeOn,
  UNDONE,
  VIEW,
  type SpotName,
} from './test-writes.ts'
import type { WriteStore } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// Decision 0029, sections 1 and 2, against a pile of values kept by hand: whatever happens on the way, in the end every
// cell has what it would have had, had each press and each value been done at once. Where somebody else has written
// meanwhile, or a press fell, less is known: then nothing of theirs is written over unseen, and what was typed last
// stands there or is asked about.

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Value = string | null
interface Done {
  readonly cell: string
  readonly from: Value
  readonly to: Value
}
const CELLS: readonly SpotName[] = ['day', 'size', 'no']
const cellOf = (record: string, spot: SpotName): string => `${record} ${spot}`
const RECORDS = ['r0', 'r1', 'r2'] as const

/** `others`: somebody else types into the same cells. */
function world(
  seed: number,
  others: boolean,
): {
  readonly step: () => Promise<void>
  readonly finish: () => Promise<void>
  readonly counts: Record<string, number>
} {
  const random = randomOf(seed)
  const below = (n: number): number => Math.floor(random() * n)
  const oneOf = <T>(all: readonly T[]): T => all[below(all.length)] as T
  const server = createServer()
  const clock = createClock()
  const counts: Record<string, number> = {}
  const count = (name: string): void => {
    counts[name] = (counts[name] ?? 0) + 1
  }
  for (const id of RECORDS)
    server.records.set(id, { version: 1, fields: { no: `N-${id}`, day: null, size: 'S' } })

  // --- the way to the server
  let isGood = false
  /** Values that have gone to the server: what is typed over them is a step of its own. */
  const gone = new Set<string>()
  const requests = new Set<string>()
  let going = 0
  let faults = 0
  const travel = <T>(
    kind: 'write' | 'undo',
    work: () => Promise<ApiResult<T>>,
  ): Promise<ApiResult<T>> =>
    new Promise((resolve) => {
      if (kind === 'undo') {
        going += 1
        if (going > 1) throw new Error('two undoings at once')
      }
      const answer = (after: number, result: ApiResult<T>): void => {
        clock.after(after, () => {
          if (kind === 'undo') going -= 1
          resolve(result)
        })
      }
      const luck = isGood ? 1 : random()
      const there = 20 + below(300)
      if (luck < 0.1) {
        count(`${kind} lost`)
        answer(there, failure('network_error'))
        return
      }
      if (luck < 0.17) {
        count(`${kind} busy`)
        answer(there, failure('service_busy', { retryAfterSeconds: 1 + below(4) }))
        return
      }
      // Never five in a row: what is given up is tested by itself.
      if (luck < 0.22 && faults < 3) {
        faults += 1
        answer(there, failure('internal_error'))
        return
      }
      clock.after(there, () => {
        void work().then((result) => {
          const isLost = luck < 0.34
          if (isLost) count(`${kind} answer lost`)
          else faults = 0
          answer(20 + below(300), isLost ? failure('network_error') : result)
        })
      })
    })
  const store: WriteStore = storeOn(
    rig({
      ...{ server, clock },
      client: {
        updateRecord: (...asked) => {
          const isAgain = requests.has(asked[3].requestId)
          requests.add(asked[3].requestId)
          for (const [spot, value] of isAgain ? [] : Object.entries(asked[3].changes))
            gone.add(`${asked[2]} ${spot} ${JSON.stringify(value)}`)
          return travel('write', () => server.update(...asked))
        },
        createRecord: server.create,
        revertOperation: (...asked) => travel('undo', () => server.revert(...asked)),
      },
    }),
  )

  // --- by hand
  const values = new Map<string, Value>()
  for (const id of RECORDS)
    for (const spot of CELLS)
      values.set(cellOf(id, spot), server.records.get(id)?.fields[spot] ?? null)
  let done: readonly Done[] = []
  let undone: readonly Done[] = []
  /** Pressed on while others wait. */
  let pressed: readonly Done[] = []
  /** Something has happened after which nobody can say more than that nothing is lost. */
  let isBlurred = others
  const pressedAfter = new Set<string>()
  const last = new Map<string, Value>()
  /** By cell: what the person saw there when they typed. */
  const seenWhen = new Map<string, Set<string>>()

  let page: ReadonlyMap<string, SeenRow> = new Map(
    server.rows().map((row) => [row.id, row] as const),
  )
  const rowNow = (record: string): SeenRow => {
    const row = page.get(record)
    if (row === undefined) throw new Error(record)
    return store.seen().rowOf(row, VIEW.id)
  }
  const drawn = (record: string, spot: SpotName): Value => {
    const cell = store.seen().cellAt(record, SPOTS[spot])
    if (cell !== undefined && cell.state !== 'refused' && cell.state !== 'asked')
      return (cell.value ?? null) as Value
    return ((rowNow(record).values as Record<string, unknown>)[spot] ?? null) as Value
  }
  const waits = (): boolean => store.seen().undoIn(VIEW.id).now !== null
  const isGone = (cell: string, value: Value, all: ReadonlySet<string> = gone): boolean =>
    all.has(`${cell} ${JSON.stringify(value)}`)
  let serial = 0

  const type = (): void => {
    const [record, spot] = [oneOf(RECORDS), oneOf(CELLS)]
    const cell = cellOf(record, spot)
    const now = drawn(record, spot)
    serial += 1
    // Also what is still shown there, and nothing at all.
    const luck = random()
    const value = luck < 0.15 ? now : luck < 0.25 && spot !== 'no' ? null : `v${String(serial)}`
    // Over a value of their own they have seen also what was there before that one.
    const passed = seenWhen.get(`${cell} ${JSON.stringify(now)}`) ?? []
    const before_ = seenWhen.get(`${cell} ${JSON.stringify(value)}`) ?? []
    seenWhen.set(
      `${cell} ${JSON.stringify(value)}`,
      new Set([...before_, ...passed, JSON.stringify(now)]),
    )
    const wasUndoing = store.seen().isUndoing(record, SPOTS[spot])
    // Another write of the same value is another one; what is typed over the one before is not known by it.
    const wasGone = new Set(gone)
    if (value !== now || wasUndoing) gone.delete(`${cell} ${JSON.stringify(value)}`)
    const couldRedo = store.seen().undoIn(VIEW.id).canRedo
    store.write(
      { view: VIEW, record, spot: SPOTS[spot], row: rowNow(record) },
      { text: value ?? '', value },
    )
    if (value !== now || wasUndoing) {
      last.set(cell, value)
      pressedAfter.delete(cell)
    } else if (last.get(cell) !== value) last.delete(cell)
    if (wasUndoing && value === now) count('the same while it is undone')
    // --- by hand
    const before = values.get(cell) ?? null
    // A press that waits for the one it is typed over falls, and the others with it.
    const isUnsent = (one: Done): boolean => one.cell === cell && !isGone(cell, one.to, wasGone)
    if (waits() && [...done, ...pressed].some(isUnsent)) isBlurred = true
    if (value === before) {
      // No step; whether it takes away what could be done again hangs on whether it had to be sent.
      if (couldRedo && !store.seen().undoIn(VIEW.id).canRedo) undone = []
      if (last.has(cell)) isBlurred ||= done.at(-1)?.cell !== cell && waits()
      const own = done.findLast((one) => one.cell === cell)
      // The same once more over one that was not sent: that is the last thing done now.
      if (own !== undefined && !isGone(cell, own.to, wasGone) && own.to === value)
        done = [...done.filter((one) => one !== own), own]
      return
    }
    undone = []
    values.set(cell, value)
    const own = done.findLast((one) => one.cell === cell)
    const isOver = own !== undefined && !isGone(cell, own.to, wasGone) && own.to === before
    if (isOver) {
      count('typed over')
      const rest = done.filter((one) => one !== own)
      // Back to what it was: there is nothing left to be undone.
      done = own.from === value ? rest : [...rest, { cell, from: own.from, to: value }]
      if (own.from === value) isBlurred = true
    } else done = [...done, { cell, from: before, to: value }]
  }
  const press = (way: 'undo' | 'redo'): void => {
    const pile = way === 'undo' ? done : undone
    const one = pile.at(-1)
    if (waits()) count('pressed while one waits')
    else pressed = []
    if (one !== undefined) pressed = [...pressed, one]
    if (one !== undefined) pressedAfter.add(one.cell)
    if (isBlurred)
      for (const id of RECORDS) for (const spot of CELLS) pressedAfter.add(cellOf(id, spot))
    store[way](VIEW)
    if (one === undefined) {
      if (!isBlurred && !waits())
        expect(store.seen().undoIn(VIEW.id).notice?.stayed?.code).toBe('none')
      return
    }
    count(way)
    if (way === 'undo') {
      done = done.slice(0, -1)
      undone = [...undone, one]
      values.set(one.cell, one.from)
    } else {
      undone = undone.slice(0, -1)
      done = [...done, one]
      values.set(one.cell, one.to)
    }
  }
  let look = 0
  let shownTurn = 0
  const showNow = (): void => {
    const rows = server.rows()
    shownTurn = store.turn()
    page = new Map(rows.map((row) => [row.id, row] as const))
    store.saw(VIEW, rows, shownTurn)
  }
  const readAll = (): void => {
    const turn = store.turn()
    const rows = server.rows()
    const then = look
    clock.after(below(2000), () => {
      // of two lists the one that was asked for later stays, and none from before the rights changed
      if (then !== look || turn < shownTurn) return
      shownTurn = turn
      page = new Map(rows.map((row) => [row.id, row] as const))
      store.saw(VIEW, rows, turn)
    })
  }

  function check(): void {
    const by = new Map<string, string>()
    for (const { record, spot, value, before, by: who } of server.commits) {
      const cell = cellOf(record, spot)
      if (by.get(cell) === 'somebody else' && who === PERSON) {
        const seen = seenWhen.get(`${cell} ${JSON.stringify(value)}`)
        expect(seen, `${cell}: ${String(value)} over ${String(before)}`).toContain(
          JSON.stringify(before),
        )
      }
      // The server leaves what somebody else has written: only what this person had there goes back.
      if (who === UNDONE) expect(by.get(cell)).not.toBe('somebody else')
      by.set(cell, who)
    }
    const { notice } = store.seen().undoIn(VIEW.id)
    if (notice?.stayed != null && notice.stayed.code !== 'none') {
      count(notice.stayed.code)
      expect(isBlurred, `${notice.stayed.code} came by itself`).toBe(true)
    }
    if (!isBlurred) expect(store.seen().problems).toEqual([])
    // What nobody has pressed on since it was typed is there, or on its way, or asked about.
    for (const [cell, value] of last) {
      if (pressedAfter.has(cell)) continue
      const [record, spot] = cell.split(' ') as [string, SpotName]
      const isThere = store.seen().cellAt(record, SPOTS[spot])?.value === value
      const mine = server.commits.findLast(
        (one) => one.record === record && one.spot === spot && one.by !== 'somebody else',
      )
      const isWritten =
        (mine?.value ?? null) === value || server.records.get(record)?.fields[spot] === value
      expect(isThere || isWritten, `${String(value)} in ${cell} is lost`).toBe(true)
    }
  }

  const step = async (): Promise<void> => {
    const luck = random()
    if (luck < 0.35) type()
    else if (luck < 0.55) press('undo')
    else if (luck < 0.7) press('redo')
    else if (luck < 0.76) readAll()
    else if (luck < 0.8) {
      count('rights')
      store.forgetRead()
      look += 1
      showNow()
    } else if (luck < 0.86 && others) {
      const id = oneOf(RECORDS)
      server.byOther(id, { [oneOf(['day', 'size'] as const)]: `o${String((serial += 1))}` })
    } else if (luck < 0.86) {
      // in a cell that this person does not touch
      server.byOther(oneOf(RECORDS), { heat: `o${String((serial += 1))}` })
      isBlurred ||= store.seen().unsaved > 0 || undone.length > 0
      // seen at once: a number is not typed over a record that has changed meanwhile
      showNow()
    } else await clock.pass(below(1500))
    await settled()
    check()
  }

  const finish = async (): Promise<void> => {
    isGood = true
    for (let i = 0; i < 200; i += 1) {
      store.wake()
      await clock.pass(1000)
      for (const { id, trouble } of store.seen().problems)
        if (trouble?.asks !== undefined) {
          count('asked')
          store.drop(id)
          // theirs stays
          for (const cell of [...last.keys()]) pressedAfter.add(cell)
        } else store.drop(id)
      if (store.seen().unsaved === 0) break
    }
    expect(store.seen().unsaved).toBe(0)
    check()
    if (isBlurred) return
    count('whole')
    for (const [cell, value] of values) {
      const [record, spot] = cell.split(' ') as [string, SpotName]
      expect(server.records.get(record)?.fields[spot] ?? null, cell).toBe(value)
      expect(drawn(record, spot), `${cell} as it is drawn`).toBe(value)
    }
    const { canUndo, canRedo } = store.seen().undoIn(VIEW.id)
    expect([canUndo, canRedo]).toEqual([done.length > 0, undone.length > 0])
    // and all the way back
    while (done.length > 0) {
      press('undo')
      await clock.pass(1000)
      check()
    }
    for (const [cell, value] of values) {
      const [record, spot] = cell.split(' ') as [string, SpotName]
      expect(server.records.get(record)?.fields[spot] ?? null, `${cell} back`).toBe(value)
    }
  }
  return { step, finish, counts }
}

/** More of them, from another number on: UNDO_RUNS=20000 UNDO_FROM=1000 */
const RUNS = Number(process.env['UNDO_RUNS'] ?? 600)
const FROM = Number(process.env['UNDO_FROM'] ?? 1)
const STEPS = 40

describe('undone and done again, whatever happens on the way', () => {
  it.each([
    [false, ['whole', 'undo answer lost', 'undo busy', 'typed over', 'rights']],
    [true, ['changed', 'asked', 'undo', 'redo']],
  ] as const)(
    'every cell has in the end what it would have had at once (others type as well: %s)',
    async (others, needed) => {
      const all: Record<string, number> = {}
      for (let seed = FROM; seed < FROM + RUNS; seed += 1) {
        const { step, finish, counts } = world(seed, others)
        try {
          for (let i = 0; i < STEPS; i += 1) await step()
          await finish()
        } catch (error) {
          throw new Error(`seed ${String(seed)}`, { cause: error })
        }
        for (const [name, n] of Object.entries(counts)) all[name] = (all[name] ?? 0) + n
      }
      // A few of them alone need not come across everything.
      if (RUNS < 600) return
      for (const name of [...needed, 'pressed while one waits', 'the same while it is undone'])
        expect(all[name] ?? 0, name).toBeGreaterThan(20)
    },
    600_000,
  )
})
