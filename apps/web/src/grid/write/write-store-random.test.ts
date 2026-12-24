import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type { WroteRecord } from '../../api/records-client.ts'
import { valueAt } from './cell-spot.ts'
import {
  createClock,
  createLocks,
  createServer,
  createStorage,
  failure,
  newId,
  PERSON,
  settled,
  SPOT_NAMES,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'
import type { WriteStore } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// Decision 0024, the first criterion of 6-3b-2: whatever happens on the way, every value that was typed
// is written into its own cell, once, or waits, or is in the list; and nothing of somebody else's is
// written over that the person did not see when they typed.

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface TypedValue {
  readonly record: string
  readonly spot: SpotName
  /** What the person saw in the cell. */
  seen: string | null
  dropped?: true
}
const cellOf = (record: string, spot: SpotName): string => `${record} ${spot}`

/** `broken`: the server fails every time, before it has written or after. */
type Weather = 'good' | 'bad' | 'broken'

/** One person at one tab, a server, and other people. */
function world(seed: number): {
  readonly step: () => Promise<void>
  readonly finish: () => Promise<void>
  readonly counts: Record<string, number>
} {
  const random = randomOf(seed)
  const below = (n: number): number => Math.floor(random() * n)
  const oneOf = <T>(all: readonly T[]): T => all[below(all.length)] as T
  const server = createServer()
  const clock = createClock()
  const storage = createStorage()
  const locks = createLocks()
  const typed = new Map<string, TypedValue>()
  const lastTyped = new Map<string, string>()
  const counts: Record<string, number> = {}
  const count = (name: string): void => {
    counts[name] = (counts[name] ?? 0) + 1
  }
  let weather: Weather = 'bad'
  let page: ReadonlyMap<string, SeenRow> = new Map()
  let life = 0
  let box: {
    readonly record: string
    readonly spot: SpotName
    readonly seen: string | null
  } | null = null
  let serial = 0
  let openedHere: ReadonlySet<string> = new Set()

  for (let i = 0; i < 4; i += 1) {
    const id = `r${String(i)}`
    server.records.set(id, { version: 1, fields: { no: `N${String(i)}`, day: null, size: 'S' } })
  }

  // --- the way to the server
  interface Flight {
    readonly record: string
    readonly isKey: boolean
    readonly until: number
    isOver: boolean
  }
  const flights = new Set<Flight>()
  const begin = (record: string, isKey: boolean): Flight => {
    for (const one of flights) if (one.isOver || one.until <= clock.now()) flights.delete(one)
    const going = [...flights]
    expect(going.length, 'requests at once').toBeLessThan(2)
    expect(
      going.some((one) => one.record === record),
      'two of one record',
    ).toBe(false)
    expect(going.length > 0 && (isKey || going.some((one) => one.isKey)), 'the key alone').toBe(
      false,
    )
    const flight = { record, isKey, until: clock.now() + 20_000, isOver: false }
    flights.add(flight)
    return flight
  }
  const travel = (
    mine: number,
    flight: Flight,
    work: () => Promise<ApiResult<WroteRecord>>,
  ): Promise<ApiResult<WroteRecord>> =>
    new Promise((resolve) => {
      const answer = (after: number, result: ApiResult<WroteRecord>): void => {
        clock.after(after, () => {
          flight.isOver = true
          if (mine === life) resolve(result)
        })
      }
      const there = 20 + below(300)
      const luck = weather === 'good' ? 1 : weather === 'broken' ? oneOf([0.13, 0.3]) : random()
      if (luck < 0.08) {
        count('lost')
        answer(there, failure('network_error'))
        return
      }
      if (luck < 0.12) {
        answer(there, failure('service_busy', { retryAfterSeconds: 1 }))
        return
      }
      if (luck < 0.15) {
        count('500')
        answer(there, failure('internal_error'))
        return
      }
      // never answered, and done all the same, sometimes long after it was given up
      const isSilent = luck < 0.21
      clock.after(isSilent ? below(30_000) : there, () => {
        void work().then((result) => {
          const isLost = !isSilent && luck < 0.33
          if (isSilent || isLost) count('answer lost')
          if (isSilent) return
          const said = luck < 0.27 ? 'network_error' : 'internal_error'
          answer(20 + below(300), isLost ? failure(said) : result)
        })
      })
    })

  let store: WriteStore
  const start = (): void => {
    life += 1
    const mine = life
    flights.clear()
    const own = <T>(value: T, dead: T): T => (mine === life ? value : dead)
    store = storeOn({
      ...{ server, locks },
      storage: {
        getItem: (name: string) => storage.getItem(name),
        setItem: (name, text) => {
          if (mine === life) storage.setItem(name, text)
        },
        removeItem: (name) => {
          if (mine === life) storage.removeItem(name)
        },
      },
      clock: {
        now: clock.now,
        pass: clock.pass,
        after: (ms, run) =>
          clock.after(ms, () => {
            own(run, () => undefined)()
          }),
      },
      client: {
        updateRecord: (...asked) => {
          const isKey = Object.hasOwn(asked[3].changes, 'no')
          const flight = begin(asked[2], isKey)
          return travel(mine, flight, () => server.update(...asked))
        },
        createRecord: (...asked) => {
          const flight = begin(asked[2].id, false)
          return travel(mine, flight, () => server.create(...asked))
        },
      },
    })
  }
  start()

  // --- the person
  const readAll = (): void => {
    const turn = store.turn()
    const rows = server.rows()
    const mine = life
    clock.after(below(weather === 'good' ? 1 : 3000), () => {
      if (mine !== life) return
      page = new Map(rows.map((row) => [row.id, row]))
      store.saw(VIEW, rows, turn)
    })
  }
  /** Of a record opened just now the draft is on screen, before any list has it. */
  const rowNow = (record: string): SeenRow | undefined => {
    const row =
      page.get(record) ?? (openedHere.has(record) ? { ...EMPTY_ROW, id: record } : undefined)
    return row === undefined ? undefined : store.seen().rowOf(row, VIEW.id)
  }
  const drawnAt = (record: string, spot: SpotName): string | null => {
    const cell = store.seen().cellAt(record, SPOTS[spot])
    if (cell !== undefined && cell.state !== 'refused' && cell.state !== 'asked')
      return cell.value as string | null
    const row = rowNow(record)
    return row === undefined ? null : ((valueAt(row.values, SPOTS[spot]) ?? null) as string | null)
  }
  const at = (record: string, spot: SpotName): Parameters<WriteStore['write']>[0] => {
    const row = page.has(record) ? rowNow(record) : undefined
    return { view: VIEW, record, spot: SPOTS[spot], ...(row === undefined ? {} : { row }) }
  }
  const nextValue = (record: string, spot: SpotName, seen: string | null): string => {
    serial += 1
    const value = `${random() < 0.06 ? 'bad' : 'v'}${String(serial)}`
    typed.set(value, { record, spot, seen })
    lastTyped.set(cellOf(record, spot), value)
    count('typed')
    return value
  }
  const isThere = (record: string): boolean => page.has(record) || openedHere.has(record)

  const type = (): void => {
    const here = [...page.keys(), ...openedHere]
    if (here.length === 0) return
    const record = box?.record ?? oneOf(here)
    if (!isThere(record)) return
    const spot = box?.spot ?? oneOf(SPOT_NAMES)
    const value = nextValue(record, spot, box === null ? drawnAt(record, spot) : box.seen)
    store.write(at(record, spot), { text: value, value })
    box = null
  }
  const openBox = (): void => {
    if (page.size === 0) return
    const [record, spot] = [oneOf([...page.keys()]), oneOf(SPOT_NAMES)]
    box = { record, spot, seen: drawnAt(record, spot) }
    store.open(at(record, spot))
    store.type('half a wo')
  }
  const openRecord = (): void => {
    serial += 1
    const record = `new${String(serial)}`
    const value = nextValue(record, 'size', null)
    store.create({ view: VIEW, record }, [{ spot: SPOTS.size, text: value, value }])
    if (random() < 0.7) {
      const no = nextValue(record, 'no', null)
      store.write({ view: VIEW, record, spot: SPOTS.no }, { text: no, value: no })
    }
    openedHere = new Set([...openedHere, record])
    count('opened')
  }
  const settleProblem = (): void => {
    const [problem] = store.seen().problems
    if (problem === undefined) return
    const { id, record, trouble, cells } = problem
    count(`problem ${trouble?.asks ?? trouble?.code ?? ''}`)
    if (trouble?.asks !== undefined && random() < 0.6) {
      for (const { value } of cells) {
        const one = typed.get(value as string)
        // what is written over is what stands there on the screen now
        const row = store.seen().rowOf(page.get(record) ?? { ...EMPTY_ROW, id: record }, VIEW.id)
        // when nothing is, the store compares with what they saw first
        if (one !== undefined && row.version > 0)
          one.seen = (valueAt(row.values, SPOTS[one.spot]) ?? null) as string
      }
      store.insist(id)
      return
    }
    if (trouble?.code === 'server_error' && random() < 0.8) {
      store.retry(id)
      return
    }
    for (const { value } of cells) {
      const one = typed.get(value as string)
      if (one !== undefined) one.dropped = true
    }
    if (problem.kind === 'create')
      for (const one of typed.values()) if (one.record === record) one.dropped = true
    store.drop(id)
  }
  const reload = async (): Promise<void> => {
    count('reload')
    if (random() < 0.5) store.flush()
    locks.releaseAll()
    start()
    page = new Map()
    box = null
    openedHere = new Set()
    await settled()
    readAll()
  }

  /** What they saw may have been a value of their own that was refused afterwards: then what was before it. */
  const hasSeen = (value: string | null, before: string | null): boolean => {
    const seen = typed.get(value ?? '')?.seen
    if (seen === undefined) return false
    return seen === before || hasSeen(seen, before)
  }

  const storedText = (): string => storage.getItem(storage.key(0) ?? '') ?? ''

  function check(): void {
    const written = server.commits.filter(({ by }) => by === PERSON)
    const values = written.map(({ value }) => value)
    expect(new Set(values).size, 'a value written twice').toBe(values.length)
    for (const { record, spot, value, before } of written) {
      const one = typed.get(value ?? '')
      expect([one?.record, one?.spot], 'the cell it was typed into').toEqual([record, spot])
      const isOwn = typed.has(before ?? '')
      if (!isOwn && !hasSeen(value, before))
        expect.fail(`${String(value)} was written over ${String(before)}, unseen`)
    }
    const { cellAt, halted } = store.seen()
    for (const [cell, value] of lastTyped) {
      const one = typed.get(value)
      if (one === undefined || one.dropped === true || values.includes(value)) continue
      const drawn = cellAt(one.record, SPOTS[one.spot])
      // The answer that somebody else is signed in: nothing is shown, and nothing is gone.
      if (halted === 'person_changed') {
        expect(drawn).toBeUndefined()
        expect(storedText(), cell).toContain(`"${value}"`)
        continue
      }
      // A cell that was open when the page went shows the text it had then; the value before it goes on.
      if (drawn !== undefined && drawn.value === undefined)
        expect(storedText(), cell).toContain(`"${value}"`)
      else expect(drawn?.value, `${value} in ${cell} is lost`).toBe(value)
    }
  }

  const step = async (): Promise<void> => {
    const luck = random()
    if (store.seen().halted === 'person_changed') {
      count('person changed')
      check()
      store.resume()
    }
    if (luck < 0.3) type()
    else if (luck < 0.36) openBox()
    else if (luck < 0.4) openRecord()
    else if (luck < 0.52)
      server.byOther(oneOf([...server.records.keys()]), { [oneOf(SPOT_NAMES)]: `o${newId()}` })
    else if (luck < 0.62) readAll()
    else if (luck < 0.7) settleProblem()
    else if (luck < 0.74) await reload()
    else if (luck < 0.745) server.remove(oneOf([...server.records.keys()]))
    else if (luck < 0.755) store.forgetRead()
    else if (luck < 0.76) {
      weather = 'broken'
      await clock.pass(100_000)
      weather = 'bad'
    } else if (luck < 0.77) {
      server.session.person = 'person-2'
      await clock.pass(3000)
      server.session.person = PERSON
    } else await clock.pass(below(luck < 0.8 ? 40_000 : 700))
    await settled()
    check()
  }

  const finish = async (): Promise<void> => {
    weather = 'good'
    store.resume()
    for (let i = 0; i < 400; i += 1) {
      if (store.seen().halted !== null) store.resume()
      store.wake()
      await clock.pass(1000)
      readAll()
      await clock.pass(1000)
      settleProblem()
      const { waiting, problems } = store.seen()
      check()
      if (waiting === 0 && problems.length === 0) break
    }
    await clock.pass(60_000)
    const { waiting, problems } = store.seen()
    expect([waiting, problems.length]).toEqual([0, 0])
    readAll()
    await clock.pass(5000)
    for (const [record, { fields, isDeleted }] of server.records) {
      if (isDeleted === true) continue
      for (const spot of SPOT_NAMES) expect(drawnAt(record, spot)).toBe(fields[spot] ?? null)
    }
    check()
  }
  readAll()
  return { step, finish, counts }
}
const EMPTY_ROW: SeenRow = { id: '', version: 0, key: null, closed: [], values: {} }

const RUNS = 250
const STEPS = 90

describe('whatever happens on the way', () => {
  it('every typed value is written once into its cell, or waits, or is listed', async () => {
    const all: Record<string, number> = {}
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const { step, finish, counts } = world(seed)
      try {
        for (let i = 0; i < STEPS; i += 1) await step()
        await finish()
      } catch (error) {
        throw new Error(`seed ${String(seed)}`, { cause: error })
      }
      for (const [name, n] of Object.entries(counts)) all[name] = (all[name] ?? 0) + n
    }
    // it is worth nothing when nothing happened
    for (const name of [
      ...['typed', 'opened', 'lost', '500', 'answer lost', 'reload', 'person changed'],
      ...['problem cell', 'problem beside', 'problem again', 'problem pattern'],
      ...['problem record_gone', 'problem server_error', 'problem left_open'],
    ])
      expect(all[name] ?? 0, name).toBeGreaterThan(5)
  }, 120_000)
})
