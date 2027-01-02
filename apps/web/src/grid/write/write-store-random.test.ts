import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type { Label } from '../types.ts'
import { spotKey, valueAt, type CellSpot } from './cell-spot.ts'
import {
  createClock,
  createLocks,
  createServer,
  createStorage,
  failure,
  isPlace,
  newId,
  OTHER_VIEW,
  PERSON,
  PLACE_NAMES,
  PLACED_OTHER_VIEW,
  PLACED_VIEW,
  PLACES,
  ruleOf,
  settled,
  SPOT_NAMES,
  SPOTS,
  storeOn,
  UNDONE,
  VIEW,
  type AnySpot,
  type PlaceLabels,
} from './test-writes.ts'
import { cardViewId, isOnPage } from './view-id.ts'
import type { WriteView } from './write-state.ts'
import type { WriteStore } from './write-store.ts'
import type { DrawnCell, Problem, SeenRow } from './writes-seen.ts'

// Decision 0024, the first criterion of 6-3b-2: whatever happens on the way, every value that was typed
// is written into its own cell, once, or waits, or is in the list; and nothing of somebody else's is
// written over that the person did not see when they typed. And no value is written into a place that is called
// something else by then than when it was typed, unless they were asked and said so (decision 0031, K87).

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ALL_SPOTS = { ...SPOTS, ...PLACES } as const satisfies Record<AnySpot, CellSpot>
/** What stands in a cell, of a place whom it names. Undefined: nothing is said of it. */
function textAt(values: SeenRow['values'], spot: AnySpot): Value | undefined {
  const value = valueAt(values, ALL_SPOTS[spot])
  if (!isPlace(spot)) return value as Value | undefined
  return value === undefined
    ? undefined
    : ((value as { readonly items: readonly { readonly id: string }[] }).items[0]?.id ?? null)
}

type Value = string | null
interface TypedValue {
  /** What the person saw in the cell, each time they typed it. */
  readonly seen: Set<Value>
  times: number
}
/** What was typed last into a cell: it is written since, or stood there then, or is drawn. */
interface Wanted {
  readonly value: Value
  readonly from: number
  readonly stood: boolean
  /** As it was, for the person: then nothing is wanted, unless a value of their own came between. */
  readonly isOld: boolean
  /**
   * What was drawn in a place, typed once more. A link of their own that was saved while the names were read again is not
   * drawn before the next list has it (`withOwn`, known-rows.ts): then nothing is wanted either.
   */
  readonly isAsDrawn: boolean
}
const cellOf = (record: string, spot: AnySpot): string => `${record} ${spot}`
const valueOf = (cell: string, value: Value): string => `${cell} ${JSON.stringify(value)}`

/** Where they look and type: the table, or the card of one record before it (decision 0032, "7b'nin tarifi"). */
interface Place {
  readonly view: WriteView
  readonly page: ReadonlyMap<string, SeenRow>
}
/** The card of one record: it is read by itself. */
interface Card extends Place {
  readonly record: string
  /** When what it shows was asked for. */
  readonly turn: number
}
/** Of a type that is in no table here. */
const isLinked = (record: string): boolean => record.startsWith('l')
const typeOf = (record: string): string => (isLinked(record) ? 'linked' : VIEW.type)
/** The same object each time, as the cards make it: with all the columns, also those the table does not have. */
interface Views {
  readonly log: WriteView
  readonly other: WriteView
  readonly cards: readonly WriteView[]
}
const viewsOf = (log: WriteView, other: WriteView): Views => ({
  ...{ log, other },
  cards: [log, other].flatMap((table) =>
    [VIEW.type, 'linked'].map((type) => ({ ...log, id: cardViewId(table.id, type), type })),
  ),
})
const PLAIN_VIEWS = viewsOf(VIEW, OTHER_VIEW)
/** Read anew, with what the places are called now. */
const placedViews = (called: PlaceLabels): Views => {
  const names = Object.fromEntries(
    PLACE_NAMES.map((place) => [spotKey(PLACES[place]), called[place]] as const),
  )
  return viewsOf({ ...PLACED_VIEW, names }, { ...PLACED_OTHER_VIEW, names })
}
const CALLED = ['Root', 'Cap', 'Fill'].map((en): Label => ({ en, tr: `${en} tr` }))

/** `broken`: the server fails every time, before it has written or after. */
type Weather = 'good' | 'bad' | 'broken'

/**
 * One person at one tab, a server, and other people. `hasCard`: a card stands before the table now and then.
 * `hasPlaces`: there are places as well, and somebody gives them other names.
 */
function world(
  seed: number,
  { hasCard = false, hasPlaces = false } = {},
): {
  readonly step: () => Promise<void>
  readonly finish: () => Promise<void>
  readonly counts: Record<string, number>
} {
  const random = randomOf(seed)
  /** Of its own: what else happens does not hang on it. */
  const undoRandom = randomOf(seed + 1_000_000)
  const windowRandom = randomOf(seed + 2_000_000)
  const cardRandom = randomOf(seed + 3_000_000)
  const placeRandom = randomOf(seed + 4_000_000)
  const names: readonly AnySpot[] = hasPlaces ? [...SPOT_NAMES, ...PLACE_NAMES] : SPOT_NAMES
  const below = (n: number): number => Math.floor(random() * n)
  const oneOf = <T>(all: readonly T[]): T => all[below(all.length)] as T
  const server = createServer()
  const clock = createClock()
  const storage = createStorage()
  const locks = createLocks()
  // half of the worlds have a rule: the size says what the material is, and that stands beside the heat number
  if (seed % 2 === 0)
    server.rules.fill = ({ size }) => (size === undefined ? {} : { material: `of ${size ?? '-'}` })
  const [root, cap] = CALLED as [Label, Label]
  if (hasPlaces) server.places.called = { first: root, second: cap }
  /** As the page has read them last: somebody may have changed the names since. */
  let views = server.places.called === null ? PLAIN_VIEWS : placedViews(server.places.called)
  const cardViewOf = (table: WriteView, record: string): WriteView => {
    const found = views.cards.find(({ id }) => id === cardViewId(table.id, typeOf(record)))
    if (found === undefined) throw new Error('no such card')
    return found
  }
  /** By a value of a place: the names it was typed under, and those they have agreed to since. */
  const meantFor = new Map<string, Set<string>>()
  const mean = (cell: string, value: Value, { en = '' }: Label): void => {
    const key = valueOf(cell, value)
    meantFor.set(key, (meantFor.get(key) ?? new Set()).add(en))
  }
  const typed = new Map<string, TypedValue>()
  const lastTyped = new Map<string, Wanted>()
  const wrong: string[] = []
  /** What the person was asked about, and said that theirs is to be written over it. */
  const agreed = new Set<string>()
  /** Left by the person, though it may be on its way: they are not told when it is written after all. */
  const left = new Set<string>()
  const counts: Record<string, number> = {}
  const count = (name: string): void => {
    counts[name] = (counts[name] ?? 0) + 1
  }
  let weather: Weather = 'bad'
  let page: ReadonlyMap<string, SeenRow> = new Map()
  let life = 0
  let view = views.log
  /** Another table, or other rights: a list that was asked for before is not shown any more. */
  let look = 0
  let shownTurn = 0
  let box: {
    readonly record: string
    readonly spot: AnySpot
    readonly seen: string | null
    readonly view: string
  } | null = null
  /** The open cell as the store has it: a table that was left may have forgotten it there. */
  let open: {
    readonly record: string
    readonly spot: AnySpot
    readonly seen: Value
    readonly view: string
    readonly text: string | null
  } | null = null
  /** Cells of this table in the order in which something was done in them, as far as it can be undone. */
  let order: string[] = []
  /** What was done last is not known here any more. */
  const withoutMoves = (): string[] => order.filter((cell) => !cell.endsWith(MOVED))
  /** The table a cell was typed in: only there it can be undone. A page that is loaded again undoes none of them. */
  let typedIn = new Map<string, string>()
  const pressedOn = new Set<string>()
  let moments = 0
  const typedWhen = new Map<string, number>()
  let pressedWhen = 0
  /** Texts of cells that were left open, and their cells: they are in the list. */
  const halves = new Map<string, string>()
  let serial = 0
  let openedHere: ReadonlySet<string> = new Set()
  let card: Card | null = null

  for (let i = 0; i < 4; i += 1) {
    const id = `r${String(i)}`
    server.records.set(id, { version: 1, fields: { no: `N${String(i)}`, day: null, size: 'S' } })
  }
  for (const id of hasCard ? ['l0', 'l1'] : [])
    server.records.set(id, { version: 1, fields: { no: id, day: null, size: 'S' } })

  // --- the way to the server
  interface Flight {
    readonly record: string
    readonly isKey: boolean
    readonly isUndo: boolean
    readonly until: number
    isOver: boolean
  }
  const flights = new Set<Flight>()
  const begin = (record: string, isKey: boolean, isUndo = false): Flight => {
    for (const one of flights) if (one.isOver || one.until <= clock.now()) flights.delete(one)
    const going = [...flights]
    // Not thrown here: the queue would take it for a request without an answer.
    if (going.filter((one) => one.isUndo === isUndo).length > (isUndo ? 0 : 1))
      wrong.push(isUndo ? 'two undoings at once' : 'three requests at once')
    if (going.some((one) => one.record === record)) wrong.push(`two of ${record} at once`)
    if (going.length > 0 && (isKey || going.some((one) => one.isKey)))
      wrong.push('a number is not changed alone')
    const flight = { record, isKey, isUndo, until: clock.now() + 20_000, isOver: false }
    flights.add(flight)
    return flight
  }
  const ofItsType = (type: string | undefined, record: string): void => {
    if (type !== typeOf(record)) wrong.push(`${record} is written as a ${String(type)}`)
  }
  const travel = <T>(
    mine: number,
    flight: Flight,
    work: () => Promise<ApiResult<T>>,
  ): Promise<ApiResult<T>> =>
    new Promise((resolve) => {
      const answer = (after: number, result: ApiResult<T>): void => {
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
          if (isSilent) {
            // long after it was given up
            answer(20_000 + below(20_000), result)
            return
          }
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
          ofItsType(asked[1], asked[2])
          const isKey = Object.hasOwn(asked[3].changes, 'no')
          const flight = begin(asked[2], isKey)
          return travel(mine, flight, () => server.update(...asked))
        },
        revertOperation: (...asked) => {
          const { type, id = '' } = asked[2].record ?? {}
          ofItsType(type, id)
          const flight = begin(id, false, true)
          return travel(mine, flight, () => server.revert(...asked))
        },
        createRecord: (...asked) => {
          ofItsType(asked[1], asked[2].id)
          const flight = begin(asked[2].id, false)
          return travel(mine, flight, () => server.create(...asked))
        },
      },
    })
    store.subscribe(() => {
      onNotice()
    })
  }
  start()

  // --- the person
  const readAll = (): void => {
    const turn = store.turn()
    const rows = server.rows(view).filter(({ id }) => !isLinked(id))
    const mine = life
    const [asked, then] = [view, look]
    clock.after(below(weather === 'good' ? 1 : 3000), () => {
      if (mine !== life) return
      // of two lists the one that was asked for later stays
      if (then === look && turn > shownTurn) {
        shownTurn = turn
        page = new Map(rows.map((row) => [row.id, row]))
      }
      store.saw(asked, rows, turn)
    })
  }
  const lookElsewhere = (): void => {
    look += 1
    page = new Map()
    openedHere = new Set()
    if (card !== null) card = { ...card, page: new Map() }
    readAll()
    readCard()
  }
  /** Only the card: the table is not told, and may show something older. */
  const readCard = (): void => {
    if (card === null) return
    const turn = store.turn()
    const { view: asked, record } = card
    const row = server.rows(asked).find(({ id }) => id === record)
    const [mine, then] = [life, look]
    clock.after(Math.floor(cardRandom() * (weather === 'good' ? 1 : 3000)), () => {
      const isWanted = card?.view === asked && card.record === record && turn > card.turn
      if (mine !== life || then !== look || !isWanted) return
      card = { view: asked, record, turn, page: new Map(row === undefined ? [] : [[row.id, row]]) }
      store.saw(asked, row === undefined ? [] : [row], turn)
    })
  }
  const table = (): Place => ({ view, page })
  /** Where the next thing is done; an open box stays where it is. */
  const somewhere = (): Place => {
    if (card === null) return table()
    if (box !== null) return box.view === view.id ? table() : card
    return card.page.size > 0 && cardRandom() < 0.5 ? card : table()
  }
  /** Of a record opened just now the draft is on screen, before any list has it. */
  const rowNow = (record: string, place = table()): SeenRow | undefined => {
    const row =
      place.page.get(record) ?? (openedHere.has(record) ? { ...EMPTY_ROW, id: record } : undefined)
    return row === undefined ? undefined : store.seen().rowOf(row, place.view.id)
  }
  const drawnAt = (record: string, spot: AnySpot, place = table()): string | null => {
    const cell = store.seen().cellAt(record, ALL_SPOTS[spot])
    if (cell !== undefined && cell.state !== 'refused' && cell.state !== 'asked')
      return cell.value as string | null
    const row = rowNow(record, place)
    return row === undefined ? null : (textAt(row.values, spot) ?? null)
  }
  /** What the place is called on the screen. */
  const headingAt = (spot: AnySpot, { view: { names: read = {} } }: Place): Label | undefined =>
    isPlace(spot) ? read[spotKey(PLACES[spot])] : undefined
  const at = (
    record: string,
    spot: AnySpot,
    place = table(),
  ): Parameters<WriteStore['write']>[0] => {
    const row = place.page.has(record) ? rowNow(record, place) : undefined
    const heading = headingAt(spot, place)
    return {
      ...{ view: place.view, record, spot: ALL_SPOTS[spot] },
      ...(row === undefined ? {} : { row }),
      ...(heading === undefined ? {} : { heading }),
    }
  }
  const intentOf = (cell: string, value: Value): TypedValue =>
    typed.get(valueOf(cell, value)) ?? { seen: new Set(), times: 0 }
  /** Something new, or what stood in the cell before, or what was typed there before. */
  const someValue = (cell: string, seen: Value, isOld: boolean): Value => {
    const before = [...typed].flatMap(([key, one]) =>
      key.startsWith(`${cell} `)
        ? [JSON.parse(key.slice(cell.length + 1)) as Value, ...one.seen]
        : [],
    )
    if (isOld) {
      count('old value')
      return oneOf([seen, ...before])
    }
    serial += 1
    return `${random() < 0.06 ? 'bad' : 'v'}${String(serial)}`
  }
  const nextValue = (
    record: string,
    spot: AnySpot,
    seen: Value,
    value = someValue(cellOf(record, spot), seen, random() < 0.25),
  ): Value => {
    const cell = cellOf(record, spot)
    const intent = intentOf(cell, value)
    typed.set(valueOf(cell, value), { seen: intent.seen.add(seen), times: intent.times + 1 })
    count('typed')
    moments += 1
    typedWhen.set(cell, moments)
    // the same once more, while the first may be on its way: that one is still wanted
    if (lastTyped.get(cell)?.value === value) return value
    const stood = (server.records.get(record)?.fields[spot] ?? null) === value
    const isOld = value === seen || hasSeen(cell, seen, value)
    const isAsDrawn = isPlace(spot) && value === seen
    lastTyped.set(cell, { value, from: server.commits.length, stood, isOld, isAsDrawn })
    return value
  }
  /** Nothing is typed into a record of which they were told that it is closed to them, or deleted. */
  const isThere = (record: string, place = table()): boolean =>
    (place.page.has(record) || (place.view === view && openedHere.has(record))) &&
    !store.seen().closed.has(record) &&
    !store.seen().deleted.has(record)

  const wasLeftOpen = (): void => {
    if (open !== null && open.text !== null) {
      halves.set(open.text, cellOf(open.record, open.spot))
      count('half a text')
    }
    open = null
  }
  const withoutHalves = (isMeant: (cell: string) => boolean): void => {
    for (const [text, cell] of halves) if (isMeant(cell)) halves.delete(text)
  }
  const write = (
    record: string,
    spot: AnySpot,
    seen: Value,
    given?: Value,
    place = table(),
  ): void => {
    const stood = drawnAt(record, spot, place)
    if (place.view !== view) count(isLinked(record) ? 'card: linked' : 'card: typed')
    const value = nextValue(record, spot, seen, given)
    const cell = cellOf(record, spot)
    const heading = headingAt(spot, place)
    if (heading !== undefined) {
      count('place: typed')
      mean(cell, value, heading)
    }
    withoutHalves((one) => one === cell)
    const isSame = open?.record === record && open.spot === spot
    if (open !== null && open.view !== place.view.id) {
      count(isSame ? 'same box elsewhere' : 'box elsewhere')
      wasLeftOpen()
    } else if (isSame) open = null
    const before = store.seen().cellAt(record, ALL_SPOTS[spot])
    store.write(at(record, spot, place), { text: value ?? '', value })
    const now = store.seen().cellAt(record, ALL_SPOTS[spot])
    // Another value than the one that is drawn is sent, whatever another view knows of the record.
    const isPlain = before === undefined && box === null && place.page.has(record)
    if (isPlain && stood === seen && value !== seen && now === undefined && !isHidden())
      wrong.push(`${String(value)} over ${String(seen)} in ${cell} is not sent`)
    // Somebody else is signed in: nothing is drawn, and what is typed is a step all the same (seed 19128).
    if (isHidden()) {
      if (intentOf(cell, value).times === 1 && value !== seen) {
        order.push(cell)
        typedIn.set(cell, view.id)
      } else order = []
      return
    }
    // The same once more while the first is on its way is nothing new.
    const isNew = before?.id !== now?.id || before?.since !== now?.since
    // What is drawn then may be a half text of another table, and what was typed no change.
    if (now?.trouble?.code === 'left_open') {
      order = withoutMoves()
      return
    }
    // Over a half text what waits beneath it: that is on its way since then, and nothing is new.
    const isBeneath = before?.trouble?.code === 'left_open' && (now?.since ?? 0) < clock.now()
    if (isBeneath && now?.value === value) return
    if (isNew || before?.value !== now?.value) {
      order.push(cell)
      typedIn.set(cell, view.id)
    }
    // Within the same moment nobody can say.
    else if (now?.since === clock.now()) order = []
  }
  const isHidden = (): boolean => store.seen().halted === 'person_changed'
  const spots = (place = table()): readonly AnySpot[] =>
    names.filter((name) => place.view.spots.includes(ALL_SPOTS[name]))
  const isTold = (record: string, spot: AnySpot, place = table()): boolean =>
    !place.page.has(record) || textAt(rowNow(record, place)?.values ?? {}, spot) !== undefined
  const type = (given?: Value, place = somewhere()): void => {
    const here = [...place.page.keys(), ...(place.view === view ? openedHere : [])]
    if (here.length === 0) return
    // often the cell that is still open in the table they come from, and what stood in it there
    const same = box === null && open !== null && random() < 0.5 ? open : null
    const record = box?.record ?? same?.record ?? oneOf(here)
    const spot = box?.spot ?? same?.spot ?? oneOf(spots(place))
    if (same !== null && (!here.includes(record) || !spots(place).includes(spot))) return
    if (!isThere(record, place) || !isTold(record, spot, place)) return
    const old = same !== null && random() < 0.5 ? same.seen : undefined
    const seen = box === null ? drawnAt(record, spot, place) : box.seen
    write(record, spot, seen, given ?? old, place)
    box = null
  }
  const openBox = (
    place = somewhere(),
    record = oneOf([...place.page.keys()]),
    spot = oneOf(spots(place)),
  ): void => {
    if (!place.page.has(record) || !isThere(record, place) || !isTold(record, spot, place)) return
    box = { record, spot, seen: drawnAt(record, spot, place), view: place.view.id }
    wasLeftOpen()
    store.open(at(record, spot, place))
    serial += 1
    const text = random() < 0.8 ? `half ${String(serial)}` : null
    if (text !== null) store.type(text)
    open = { record, spot, seen: drawnAt(record, spot, place), view: place.view.id, text }
  }
  /** A value is on its way, its cell is opened again, and then the record is closed to them. */
  const refusedInBox = async (): Promise<void> => {
    const place = somewhere()
    const here = [...place.page.keys()]
    if (here.length === 0) return
    const [record, spot] = [oneOf(here), oneOf(spots(place))]
    if (!isThere(record, place) || !isTold(record, spot, place)) return
    const isInBox = box?.record === record && box.spot === spot
    const seen = isInBox ? (box?.seen ?? null) : drawnAt(record, spot, place)
    write(record, spot, seen, undefined, place)
    const value = lastTyped.get(cellOf(record, spot))?.value
    openBox(place, record, spot)
    server.session.refusal = oneOf(['forbidden', 'not_found'])
    await clock.pass(800)
    server.session.refusal = null
    count('refused in the box')
    if (random() < 0.7) type(value)
  }
  const openRecord = (): void => {
    serial += 1
    const record = `new${String(serial)}`
    const value = nextValue(record, 'size', null, `v${String(serial)}`)
    if (open !== null && open.view !== view.id) wasLeftOpen()
    // The queue holds one box: what is opened in another view leaves it, also an empty one.
    if (box !== null && box.view !== view.id) box = null
    store.create({ view, record }, [{ spot: SPOTS.size, text: value ?? '', value }])
    order.push(cellOf(record, 'size'))
    if (random() < 0.7) write(record, 'no', null)
    if (hasPlaces && placeRandom() < 0.7) write(record, 'first', null)
    openedHere = new Set([...openedHere, record])
    count('opened')
  }
  const spotOf = ({ field, slot }: CellSpot): AnySpot =>
    names.find((name) => {
      const one: CellSpot = ALL_SPOTS[name]
      return one.field === field && one.slot === slot
    }) ?? 'no'
  const leaveAll = (isMeant: (cell: string) => boolean): void => {
    for (const cell of lastTyped.keys()) if (isMeant(cell)) lastTyped.delete(cell)
    for (const key of typed.keys()) if (isMeant(key)) left.add(key)
  }
  /** Typed over here since, a write of another table is a step of this one. */
  const isOfHere = ({ view: of, record, cells }: Problem): boolean =>
    cells.some(({ spot }) => {
      const typedAt = typedIn.get(cellOf(record, spotOf(spot)))
      return typedAt === undefined ? isOnPage(of, view.id) : typedAt === view.id
    })
  /** A write that was listed goes once more: that is the last that was done now. */
  const goesAgain = (problem: Problem): void => {
    const { id, kind, record, cells } = problem
    const before = order
    // Of a text that could not be read nothing is tried again.
    if (isOfHere(problem) && cells.every(({ value }) => value !== undefined))
      order = [...before, ...cells.map(({ spot }) => cellOf(record, spotOf(spot)))]
    // What was typed into a record is never older than its opening; also where the order was not known any more.
    if (kind === 'create') {
      const later = names
        .filter((spot) => {
          const cell = store.seen().cellAt(record, ALL_SPOTS[spot])
          return cell?.value !== undefined && cell.id !== id
        })
        .map((spot) => cellOf(record, spot))
      const known = before.filter((cell) => later.includes(cell))
      const others = later
        .filter((cell) => !known.includes(cell) && typedIn.get(cell) === view.id)
        .toSorted((a, b) => (typedWhen.get(a) ?? 0) - (typedWhen.get(b) ?? 0))
      order = [...order, ...others, ...known]
    }
  }
  const settleProblem = (): void => {
    const [problem] = store.seen().problems
    if (problem === undefined) return
    const { id, record, trouble, cells } = problem
    count(`problem ${trouble?.asks ?? trouble?.code ?? ''}`)
    // the buttons are not in the cell: it is left as it was
    if (box?.record === record) {
      store.close(box.view)
      box = null
      open = null
    }
    const isOfPlace = trouble?.code === 'place_renamed'
    if (isOfPlace && placeRandom() < 0.7) {
      if (cells.some(({ isUnread }) => isUnread === true)) {
        count('place: not read yet')
        store.insist(id)
        return
      }
      count('place: agreed')
      for (const { spot, value, renamedTo } of cells)
        if (renamedTo !== undefined && value !== undefined)
          mean(cellOf(record, spotOf(spot)), value as Value, renamedTo)
      store.insist(id)
      goesAgain(problem)
      return
    }
    // Of the card or of the table: the question is the same, and each says what stands there as it knows it.
    const [answering = problem.view] = [view.id, card?.view.id]
      .filter((id) => id !== problem.view && store.seen().typeOf(id ?? '') === problem.type)
      .filter(() => cardRandom() < 0.5)
    if (trouble?.asks !== undefined && !isOfPlace && random() < 0.6) {
      if (answering !== problem.view) count('card: answered beside')
      for (const { spot } of cells) {
        // what is written over is what stands there on the screen now
        const beside = answering === problem.view ? null : store.seen().known(record, answering)
        // Without that column it says that it does not know what stands there.
        const isKnown = beside !== null && textAt(beside.values, spotOf(spot)) !== undefined
        const row = isKnown
          ? beside
          : store.seen().rowOf({ ...EMPTY_ROW, id: record }, problem.view)
        const shown = textAt(row.values, spotOf(spot))
        // when nothing is, the store compares with what they saw first
        if (row.version > 0 && shown !== undefined)
          agreed.add(valueOf(cellOf(record, spotOf(spot)), shown))
      }
      store.insist(id)
      // A write of another table is a step of that one.
      if (isOfHere(problem)) order.push(...cells.map(({ spot }) => cellOf(record, spotOf(spot))))
      return
    }
    if (trouble?.asks === undefined && random() < (trouble?.code === 'server_error' ? 0.6 : 0.2)) {
      count('retry')
      store.retry(id)
      goesAgain(problem)
      return
    }
    for (const { value, text, spot } of cells) {
      halves.delete(text)
      const cell = cellOf(record, spotOf(spot))
      if (value === undefined) continue
      if (lastTyped.get(cell)?.value === value) lastTyped.delete(cell)
      // with those that were typed before it
      for (const key of typed.keys()) if (key.startsWith(`${cell} `)) left.add(key)
    }
    if (problem.kind === 'create') {
      leaveAll((cell) => cell.startsWith(`${record} `))
      withoutHalves((cell) => cell.startsWith(`${record} `))
      // of a record that was not opened all is left, also the cell that is open in another table
      if (open?.record === record) open = null
    }
    store.drop(id)
  }
  /**
   * "Undo" or "Redo": what has become of the cell from then on is not what was typed there last. Nothing that was done
   * after it is still waiting: it would have been passed over.
   */
  let lastNotice = ''
  const onNotice = (): void => {
    const { notice } = store.seen().undoIn(view.id)
    if (notice?.stayed != null && notice.id !== lastNotice)
      count(`not undone ${notice.stayed.code}`)
    // Of a press that waited for others it is only seen now which cell it was for.
    for (const { spot } of notice?.id === lastNotice ? [] : (notice?.done ?? [])) {
      const cell = cellOf(notice?.record ?? '', spotOf(spot))
      if ((typedWhen.get(cell) ?? 0) > pressedWhen) continue
      lastTyped.delete(cell)
      for (const key of typed.keys()) if (key.startsWith(`${cell} `)) left.add(key)
    }
    lastNotice = notice?.id ?? lastNotice
  }
  /** What was typed in the cell and still waits. A text that was left in its box is no step: what lies under it may be. */
  const typedStill = (
    record: string,
    spot: AnySpot,
  ): Pick<DrawnCell, 'id' | 'state'> | undefined => {
    const { cellAt, beneath, problems } = store.seen()
    const cell = cellAt(record, ALL_SPOTS[spot])
    // Whatever is said of it: only such a text has no value here.
    if (cell === undefined || cell.value !== undefined) return cell
    if (beneath(record, ALL_SPOTS[spot]) !== undefined) return { id: '', state: 'waiting' }
    return problems
      .filter((one) => one.record === record)
      .flatMap(({ cells }) => cells)
      .find((one) => one.value !== undefined && spotOf(one.spot) === spot)
  }
  const waitsIn = (record: string, spot: AnySpot): string | undefined => {
    const cell = typedStill(record, spot)
    if (!hasPlaces) return cell?.state
    // What they have agreed to may be a part of the opening of its record since, which is older.
    const isOfOpening = store
      .seen()
      .problems.some(({ id, kind }) => id === cell?.id && kind === 'create')
    return isOfOpening ? undefined : cell?.state
  }
  const press = (way: 'undo' | 'redo'): void => {
    // On the page it is one order, wherever the key is pressed.
    const pressedIn = card !== null && cardRandom() < 0.5 ? card.view : view
    if (pressedIn !== view) count(`card: ${way}`)
    const typedInto = [...lastTyped.keys()].map((cell) => cell.split(' ')[0] ?? '')
    const cells = [...new Set([...server.records.keys(), ...openedHere, ...typedInto])].flatMap(
      (record) => names.map((spot) => ({ record, spot, cell: cellOf(record, spot) })),
    )
    const wasUndoing = new Set(
      cells
        .filter(({ record, spot }) => store.seen().isUndoing(record, ALL_SPOTS[spot]))
        .map(({ cell }) => cell),
    )
    moments += 1
    pressedWhen = moments
    const isFirst = store.seen().undoIn(view.id).now === null
    // Which of them it is for is not seen here.
    if (!isFirst) order = withoutMoves()
    const move = isFirst && way === 'undo' && order.at(-1)?.endsWith(MOVED) === true
    const toldBefore = store.seen().undoIn(view.id).notice?.id
    const wasUndone = new Set([...store.seen().deleted.keys()].filter(store.seen().mayChange))
    store[way](pressedIn)
    // Of an opening they are asked first; here they say no (records are deleted in undo-random.test.ts).
    const { notice, question } = store.seen().undoIn(view.id)
    if (question !== null) {
      count('asked to delete')
      // Of the last that was done: what waits was not typed after the record they are asked about.
      const at_ =
        question.was === undefined
          ? order.findLastIndex((cell) => cell.startsWith(`${question.record} `))
          : order.lastIndexOf(`${question.record}${MOVED}`)
      for (const other of new Set(
        isFirst && way === 'undo' && at_ !== -1 ? order.slice(at_ + 1) : [],
      )) {
        if (other.endsWith(MOVED)) {
          wrong.push(`asked about ${question.record}, and ${other} was after it`)
          continue
        }
        const [record, spot] = other.split(' ') as [string, AnySpot]
        const state = waitsIn(record, spot)
        if (state !== undefined && !store.seen().isUndoing(record, ALL_SPOTS[spot]))
          wrong.push(`asked about ${question.record}, and ${other} was typed after it (${state})`)
      }
      store.answer(question.id, false)
    }
    // While they are asked, what the press before has done is still told: this one has done nothing.
    const isOfThis = notice !== null && notice.id !== toldBefore
    const done = new Set(
      isOfThis ? notice.done.map(({ spot }) => cellOf(notice.record ?? '', spotOf(spot))) : [],
    )
    const touched = cells.filter(
      ({ record, spot, cell }) =>
        done.has(cell) ||
        (store.seen().isUndoing(record, ALL_SPOTS[spot]) && !wasUndoing.has(cell)),
    )
    // Out of the bin by this press, though something stands after it in the order: that was no change, and is not there
    // to be undone. What still waits would have been.
    const back = order.findLastIndex((cell) => {
      const [record = ''] = cell.split(' ')
      const isOnItsWay = !wasUndone.has(record) && store.seen().mayChange(record)
      return cell.endsWith(MOVED) && store.seen().deleted.has(record) && isOnItsWay
    })
    if (isFirst && way === 'undo' && !move && back !== -1) {
      for (const other of order.slice(back + 1)) {
        const [record, spot] = other.split(' ') as [string, AnySpot]
        if (other.endsWith(MOVED) || waitsIn(record, spot) !== undefined)
          wrong.push(`${order[back] ?? ''} was undone, and ${other} was after it`)
      }
      count('undo of a deletion behind no change')
      order = order.toSpliced(back, 1)
      return
    }
    // Pressed on before, and it could not be done then: that may be what was done last.
    if (move && !touched.some(({ cell }) => pressedOn.has(cell))) {
      const [record = ''] = (order.at(-1) ?? '').split(' ')
      if (touched.length > 0) wrong.push(`${record} was deleted last, and a cell was undone`)
      count(question === null ? 'undo of a deletion' : 'undo of a return')
      if (question === null) order = order.slice(0, -1)
      return
    }
    // That was the last: said, and done with.
    if (/^(deletion|return)_unsure$/u.test(notice?.stayed?.code ?? ''))
      order = order.filter((cell) => cell !== `${notice?.record ?? ''}${MOVED}`)
    // It came back into the list, where it is asked about: that is the last that was done now.
    if (way === 'redo' && touched.length === 0 && notice?.stayed?.code !== 'none')
      order = withoutMoves()
    if (touched.length > 0) count(way)
    // It waits for the presses of another table: which of these it is for is not seen here. Nor is it when the names were
    // read again meanwhile and several of them are done at once: only the last of those is told.
    else if (store.seen().undoIn(view.id).now !== null)
      for (const cell of hasPlaces && order.length === 0 ? [...lastTyped.keys()] : order) {
        lastTyped.delete(cell)
        for (const key of typed.keys()) if (key.startsWith(`${cell} `)) left.add(key)
      }
    for (const { cell } of touched) {
      const at_ = order.lastIndexOf(cell)
      // Pressed on before, and it could not be done then: where it stands is not known here any more.
      const isAgain = at_ === -1 && pressedOn.has(cell)
      const later = isFirst && way === 'undo' && !isAgain ? order.slice(at_ + 1) : []
      pressedOn.add(cell)
      for (const other of new Set(later)) {
        if (other.endsWith(MOVED)) {
          wrong.push(`${cell} was undone, and ${other} was after it`)
          continue
        }
        const [record, spot] = other.split(' ') as [string, AnySpot]
        const state = waitsIn(record, spot)
        if (
          other !== cell &&
          state !== undefined &&
          !store.seen().isUndoing(record, ALL_SPOTS[spot])
        )
          wrong.push(`${cell} was undone, and ${other} was typed after it (${state})`)
      }
      // Typed there more than once, an older one of it may still be the last that was done.
      if (order.filter((other) => other === cell).length > 1) order = withoutMoves()
      order = [...order.filter((other) => other !== cell), ...(way === 'redo' ? [cell] : [])]
      lastTyped.delete(cell)
      // What stands there again may wait since it was typed in another table: it is a step of that one.
      if (way === 'undo') typedIn.delete(cell)
      else typedIn.set(cell, view.id)
      for (const key of typed.keys()) if (key.startsWith(`${cell} `)) left.add(key)
    }
  }
  // --- a window that deletes a record, or brings one back: it asks the server itself
  const agreedTo: string[] = []
  const windowDice = (n: number): number => Math.floor(windowRandom() * n)
  /** The same request until there is an answer, or nobody waits any more; null then. */
  async function answerTo<T>(work: () => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> {
    for (let tries = 0; tries < 4; tries += 1) {
      await clock.pass(windowDice(1500))
      const luck = weather === 'good' ? 1 : windowRandom()
      if (luck < 0.3) continue
      const result = await work()
      await clock.pass(windowDice(1500))
      if (luck > 0.55) return result
      count('window: answer lost')
    }
    return null
  }
  const frameNow = (): { requestId: string; person: string; columns: readonly string[] } => ({
    ...{ requestId: newId(), person: PERSON, columns: view.columns },
  })
  async function eraseInWindow(): Promise<void> {
    const here = [...page.keys()].filter((one) => isThere(one))
    const record = here[windowDice(here.length)]
    if (record === undefined) return
    const [mine, table] = [life, view]
    const held = store.seen().heldFrom(record)
    const isWaiting = names.some((spot) => {
      const cell = store.seen().cellAt(record, ALL_SPOTS[spot])
      return cell !== undefined || store.seen().isUndoing(record, ALL_SPOTS[spot])
    })
    if (isWaiting && held === null)
      wrong.push(`${record} may be deleted, and something waits in it`)
    if (held !== null) {
      count(`window: held ${held}`)
      return
    }
    // Two presses at most: the first may find out that somebody else has changed it.
    let version = rowNow(record)?.version ?? 0
    for (let presses = 0; presses < 2; presses += 1) {
      const asked = store.turn()
      const frame = { ...frameNow(), version }
      if (windowRandom() < 0.2) server.byOther(record, { heat: `o${newId()}` })
      const result = await answerTo(() => {
        const before = server.moves.length
        const answer = server.erase('', '', record, frame)
        // Said yes and refused, it stands for no other deletion.
        if (server.moves.length > before) agreedTo.push(record)
        return answer
      })
      if (mine !== life) return
      if (result === null) {
        count('window: unsure')
        store.removed({ view: table, record, operation: null }, asked)
        order.push(`${record}${MOVED}`)
        return
      }
      if (result.ok) {
        count('window: deleted')
        store.removed({ view: table, record, operation: result.data.operationId }, asked)
        order.push(`${record}${MOVED}`)
        return
      }
      const { code, recordRefusal } = result.error
      count(`window: ${code}`)
      if (code === 'record_deleted') store.foundDeleted(record)
      if (code !== 'version_conflict') return
      version = recordRefusal?.now?.version ?? 0
    }
  }
  async function bringBackInWindow(): Promise<void> {
    const gone = [...server.records].flatMap(([id, one]) =>
      one.isDeleted === true && !isLinked(id) ? [id] : [],
    )
    const record = gone[windowDice(gone.length)]
    if (record === undefined) return
    const [mine, table, asked, frame] = [life, view, store.turn(), frameNow()]
    const result = await answerTo(() => server.bringBack('', '', record, frame))
    if (mine !== life || (result !== null && !result.ok)) return
    count(result === null ? 'window: unsure' : 'window: back')
    const { operationId: operation, record: row } = result?.data ?? {
      ...{ operationId: null, record: null },
    }
    store.restored({ view: table, record, operation, row }, asked)
    order.push(`${record}${MOVED}`)
  }
  const inWindow = async (): Promise<void> => {
    if (box !== null || store.seen().halted !== null || !store.isRead()) return
    if (windowRandom() < 0.7) await eraseInWindow()
    else await bringBackInWindow()
  }

  const undoSome = async (): Promise<void> => {
    if (box !== null || open !== null) return
    const [last = '', luck] = [order.at(-1), undoRandom()]
    const isMove = last.endsWith(MOVED)
    if (luck < 0.5) await clock.pass(3000)
    const [record = '', spot] = last.split(' ') as [string?, AnySpot?]
    if (luck < 0.2 && spot !== undefined && !isMove)
      server.byOther(record, { [spot]: `o${newId()}` })
    press('undo')
    if (luck < 0.1) press('undo')
    if (undoRandom() < 0.4) await clock.pass(undoRandom() * 3000)
    if (undoRandom() < 0.4) press('redo')
  }
  const changeRights = (): void => {
    const spot = oneOf(['size', 'day', 'heat', 'material'] as const)
    if (!server.closed.delete(spot)) server.closed.add(spot)
    count('rights')
    store.forgetRead()
    lookElsewhere()
  }
  const changeTable = (): void => {
    count('other table')
    if (box === null && page.size > 0 && random() < 0.4) openBox()
    const luck = random()
    if (box !== null && luck < 0.3) {
      store.close(box.view)
      open = null
      // once a table may forget to say that it is gone, but not when the person comes back to it
    } else if (luck < 0.6 || (open !== null && open.view !== view.id)) {
      store.leave(open?.view ?? view.id)
      wasLeftOpen()
    }
    box = null
    card = null
    view = view.id === VIEW.id ? views.other : views.log
    order = []
    lookElsewhere()
  }
  /** Somebody gives a place another name, or lets the two change theirs; the page is not told. */
  const renamePlaces = (): void => {
    const { called } = server.places
    if (called === null) return
    const { first, second } = called
    const third = CALLED.find((one) => one !== first && one !== second) ?? first
    const luck = placeRandom()
    server.places.called =
      luck < 0.4
        ? { first: second, second: first }
        : luck < 0.7
          ? { first: third, second }
          : { first, second: third }
    count('place: renamed')
  }
  /** The page reads the table again, with the names of now: what is in a box is listed (modules/use-table.ts). */
  const readNames = (): void => {
    if (server.places.called === null) return
    count('place: read')
    store.forgetRead()
    if (open !== null) {
      store.leave(open.view)
      wasLeftOpen()
    }
    box = null
    views = placedViews(server.places.called)
    view = view.id === VIEW.id ? views.log : views.other
    if (card !== null) card = { ...card, view: cardViewOf(view, card.record) }
    lookElsewhere()
  }
  /** Refused for a name it has not read, the page reads the table by itself (modules/use-table.ts). */
  let outdatedSeen = 0
  const readWhenOutdated = (): void => {
    const { outdated } = store.seen()
    if (outdated > outdatedSeen && placeRandom() < 0.5) readNames()
    outdatedSeen = outdated
  }
  const inPlaces = (): void => {
    readWhenOutdated()
    const luck = placeRandom()
    if (luck < 0.07) renamePlaces()
    else if (luck < 0.1) readNames()
    else if (luck < 0.13) {
      renamePlaces()
      readNames()
      // What was saved under the old name is not taken back.
      if (placeRandom() < 0.5) press('undo')
    }
  }
  const reload = async (): Promise<void> => {
    count('reload')
    if (random() < 0.5) {
      store.flush()
      wasLeftOpen()
    }
    open = null
    order = []
    typedIn = new Map()
    locks.releaseAll()
    start()
    outdatedSeen = 0
    if (server.places.called !== null) {
      views = placedViews(server.places.called)
      view = view.id === VIEW.id ? views.log : views.other
    }
    shownTurn = 0
    page = new Map()
    box = null
    card = null
    openedHere = new Set()
    await settled()
    readAll()
  }

  const leaveEverything = (): void => {
    count('all is left')
    store.dropAll()
    order = []
    box = null
    open = null
    halves.clear()
    leaveAll(() => true)
  }

  // --- the card before the table
  const cardDice = <T>(all: readonly T[]): T => all[Math.floor(cardRandom() * all.length)] as T
  /** What is in its box goes to the record it was opened on; where that is not known any more it is listed. */
  const shutCard = (): void => {
    if (card !== null && box?.view === card.view.id) {
      const { record, spot, seen, view: id } = box
      if (isThere(record, card) && isTold(record, spot, card) && cardRandom() < 0.7) {
        count('card: written as it went')
        write(record, spot, seen, undefined, card)
      } else if (cardRandom() < 0.5) {
        store.close(id)
        open = null
      } else {
        store.leave(id)
        wasLeftOpen()
      }
      box = null
    }
    card = null
  }
  const openCard = (): void => {
    shutCard()
    const record = cardDice([...page.keys(), 'l0', 'l1'])
    card = { view: cardViewOf(view, record), record, page: new Map(), turn: 0 }
    store.saw(card.view, [], store.turn())
    count('card: opened')
    readCard()
  }
  /**
   * Somebody else changes a cell, and only one of the two views reads it. In the other one the new value is drawn by
   * then, and there they put back what stood there before.
   */
  const putBackBeside = async (): Promise<void> => {
    if (card === null || box !== null) return
    const { record } = card
    const isInCard = cardRandom() < 0.5
    const spot = cardDice(spots(isInCard ? card : table()))
    const place = (): Place => (isInCard && card !== null ? card : table())
    if (!place().page.has(record)) return
    const old = drawnAt(record, spot, place())
    if (cardRandom() < 0.5) type(undefined, place())
    await clock.pass(2000)
    server.byOther(record, { [spot]: `o${newId()}` })
    if (isInCard) readAll()
    else readCard()
    await clock.pass(3000)
    if (!place().page.has(record)) return
    const drawn = drawnAt(record, spot, place())
    if (drawn === old || !isThere(record, place()) || !isTold(record, spot, place())) return
    count('card: put back')
    write(record, spot, drawn, old, place())
  }
  const inCard = async (): Promise<void> => {
    const luck = cardRandom()
    if (card === null || luck < 0.15) openCard()
    else if (luck < 0.45) readCard()
    else if (luck < 0.55) shutCard()
    else if (luck < 0.85) await putBackBeside()
    else if (luck < 0.9) {
      leaveEverything()
      press('undo')
    }
  }

  /** What they saw may have been a value of their own that was refused afterwards: then what was before it. */
  const hasSeen = (
    cell: string,
    value: Value,
    before: Value,
    passed: readonly Value[] = [],
  ): boolean =>
    [...intentOf(cell, value).seen].some(
      (seen) =>
        seen === before ||
        (!passed.includes(seen) && hasSeen(cell, seen, before, [...passed, value, seen])),
    )

  const storedText = (): string => storage.getItem(storage.key(0) ?? '') ?? ''

  function check(): void {
    expect(wrong).toEqual([])
    // Each deletion was agreed to in a window; to the questions of "Undo" and "Redo" they say no here.
    const taken = [...agreedTo]
    for (const move of server.moves.filter((one) => one.endsWith(' deleted'))) {
      const at_ = taken.indexOf(move.split(' ')[0] ?? '')
      expect(at_, `${move}, and nobody has said so`).not.toBe(-1)
      taken.splice(at_, 1)
    }
    const times = new Map<string, number>()
    /** What the rules have written for this person: their own doing, though they may not have seen it yet. */
    const ruled = new Set<string>()
    const writers = new Map<string, string>()
    for (const { record, spot, value, before, by, called } of server.commits) {
      if (by === ruleOf(PERSON)) ruled.add(valueOf(cellOf(record, spot), value))
      const cell = cellOf(record, spot)
      const writer = writers.get(cell)
      writers.set(cell, by)
      // The server gives back only what this person has replaced themselves.
      if (by === UNDONE && writer === 'somebody else')
        expect.fail(`${cell} was undone over ${String(before)}`)
      if (by !== PERSON) continue
      const key = valueOf(cell, value)
      if (called !== undefined)
        expect([...(meantFor.get(key) ?? [])], `${key}, the name it is written under`).toContain(
          called.en,
        )
      times.set(key, (times.get(key) ?? 0) + 1)
      expect(times.get(key), `how often ${key} is written`).toBeLessThanOrEqual(
        intentOf(cell, value).times,
      )
      const old = valueOf(cell, before)
      const isOwn = writer === UNDONE || typed.has(old) || agreed.has(old) || ruled.has(old)
      if (ruled.has(old)) count('over a rule')
      if (!isOwn && !hasSeen(cell, value, before))
        expect.fail(`${key} was written over ${String(before)}, unseen`)
    }
    const { cellAt, rowOf, halted, problems } = store.seen()
    const texts = new Set(problems.flatMap(({ cells }) => cells.map(({ text }) => text)))
    for (const [text, cell] of halves)
      if (halted === 'person_changed') expect(storedText(), cell).toContain(`"${text}"`)
      else expect(texts.has(text), `"${text}" of ${cell} is lost`).toBe(true)
    for (const [cell, { value, from, stood, isOld, isAsDrawn }] of lastTyped) {
      const [record, spot] = cell.split(' ') as [string, AnySpot]
      const isWritten = server.commits
        .slice(from)
        .some((one) => one.record === record && one.spot === spot && one.value === value)
      if (stood || isWritten) continue
      const last = server.commits.findLast((one) => one.record === record && one.spot === spot)
      const isOwnThere = last?.by === PERSON && !left.has(valueOf(cell, last.value))
      if (isAsDrawn || (isOld && !isOwnThere)) continue
      const drawn = cellAt(record, ALL_SPOTS[spot])
      const text = value === null ? '"value":null' : `"${value}"`
      // The answer that somebody else is signed in: nothing is shown, and nothing is gone.
      if (halted === 'person_changed') {
        expect(drawn).toBeUndefined()
        expect(storedText(), cell).toContain(text)
        continue
      }
      // A cell that was open when the page went shows the text it had then; the value before it goes on.
      if (drawn !== undefined && drawn.value === undefined)
        expect(storedText(), cell).toContain(text)
      else expect(drawn?.value, `${String(value)} in ${cell} is lost`).toBe(value)
    }
    for (const id of server.records.keys())
      for (const spot of server.closed) {
        for (const { id: from } of [view, ...(card === null ? [] : [card.view])]) {
          const { values } = rowOf({ ...EMPTY_ROW, id }, from)
          expect(textAt(values, spot), `${spot} is closed`).toBeUndefined()
        }
      }
  }

  const step = async (): Promise<void> => {
    const luck = random()
    if (store.seen().halted === 'person_changed') {
      count('person changed')
      check()
      store.resume()
    }
    if (undoRandom() < 0.06) await undoSome()
    if (windowRandom() < 0.05) await inWindow()
    if (hasCard && cardRandom() < 0.25) await inCard()
    if (hasPlaces) inPlaces()
    if (luck < 0.3) type()
    else if (luck < 0.36) openBox()
    else if (luck < 0.4) openRecord()
    else if (luck < 0.52)
      server.byOther(oneOf([...server.records.keys()]), { [oneOf(names)]: `o${newId()}` })
    else if (luck < 0.62) readAll()
    else if (luck < 0.7) settleProblem()
    else if (luck < 0.74) await reload()
    else if (luck < 0.745) server.remove(oneOf([...server.records.keys()]))
    else if (luck < 0.757) changeRights()
    else if (luck < 0.78) changeTable()
    else if (luck < 0.79) await refusedInBox()
    else if (luck < 0.792) leaveEverything()
    else if (luck < 0.8) {
      weather = 'broken'
      await clock.pass(100_000)
      weather = 'bad'
    } else if (luck < 0.81) {
      server.session.person = 'person-2'
      await clock.pass(3000)
      server.session.person = PERSON
    } else await clock.pass(below(luck < 0.84 ? 40_000 : 700))
    await settled()
    check()
  }

  const finish = async (): Promise<void> => {
    weather = 'good'
    store.resume()
    readNames()
    for (let i = 0; i < 400; i += 1) {
      if (store.seen().halted !== null) store.resume()
      store.wake()
      await clock.pass(1000)
      readAll()
      readCard()
      await clock.pass(1000)
      settleProblem()
      const { waiting, problems } = store.seen()
      check()
      const isUndoing = store.seen().undoIn(view.id).now !== null
      if (waiting === 0 && problems.length === 0 && !isUndoing) break
    }
    await clock.pass(60_000)
    const { waiting, problems } = store.seen()
    expect([waiting, problems.length]).toEqual([0, 0])
    expect(store.seen().undoIn(view.id).now, 'an undoing that never ends').toBeNull()
    for (let i = 0; i < 2; i += 1) {
      changeTable()
      await clock.pass(5000)
      for (const [record, { fields, isDeleted }] of server.records) {
        if (isDeleted === true) continue
        expect(store.seen().deleted.has(record), `${record} is drawn as deleted`).toBe(false)
        const places = isLinked(record) ? [] : [table()]
        if (hasCard) {
          const asked = cardViewOf(view, record)
          const row = server.rows(asked).find(({ id }) => id === record)
          store.saw(asked, row === undefined ? [] : [row], store.turn())
          places.push({ view: asked, page: new Map(row === undefined ? [] : [[record, row]]) })
        }
        for (const place of places)
          for (const spot of spots(place))
            if (isPlace(spot) || !server.closed.has(spot))
              expect(drawnAt(record, spot, place)).toBe(fields[spot] ?? null)
      }
      check()
    }
  }
  readAll()
  return { step, finish, counts }
}
/** In the order of what was done: the record was deleted, or brought back. */
const MOVED = ' @'
const EMPTY_ROW: SeenRow = { id: '', version: 0, key: null, closed: [], values: {} }

/** More of them, from another number on: QUEUE_RUNS=20000 QUEUE_FROM=1000 */
const RUNS = { table: 500, card: 250, places: 250 } as const
const FROM = Number(process.env['QUEUE_FROM'] ?? 1)
const STEPS = 90

/** They fell in a long run once: always among them. */
const FALLEN = { table: [], card: [], places: [19_128] } as const

async function runAll(kind: keyof typeof RUNS, names: readonly string[]): Promise<void> {
  const runs = Number(process.env['QUEUE_RUNS'] ?? RUNS[kind])
  const all: Record<string, number> = {}
  for (const seed of [...FALLEN[kind], ...Array.from({ length: runs }, (_, i) => FROM + i)]) {
    // Every second time also with a card before the table.
    const hasPlaces = kind === 'places'
    const hasCard = kind === 'card' || (hasPlaces && seed % 4 < 2)
    const { step, finish, counts } = world(seed, { hasCard, hasPlaces })
    try {
      for (let i = 0; i < STEPS; i += 1) await step()
      await finish()
    } catch (error) {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    }
    for (const [name, n] of Object.entries(counts)) all[name] = (all[name] ?? 0) + n
  }
  // it is worth nothing when nothing happened
  if (runs < RUNS[kind]) return
  for (const name of names) expect(all[name] ?? 0, name).toBeGreaterThan(5)
}

describe('whatever happens on the way', () => {
  it('every typed value is written once into its cell, or waits, or is listed', async () => {
    await runAll('table', [
      ...['typed', 'opened', 'lost', '500', 'answer lost', 'reload', 'person changed'],
      ...['problem cell', 'problem beside', 'problem again', 'problem pattern'],
      ...['problem record_gone', 'problem server_error', 'problem left_open'],
      ...['old value', 'other table', 'rights', 'refused in the box', 'retry', 'all is left'],
      ...['half a text', 'box elsewhere', 'same box elsewhere', 'over a rule'],
      ...['undo', 'redo', 'not undone changed', 'not undone row_unsaved', 'asked to delete'],
      ...['window: deleted', 'window: back', 'window: unsure', 'window: answer lost'],
      ...['window: held saving', 'window: held unsaved', 'window: version_conflict'],
      ...['undo of a deletion', 'undo of a return', 'not undone deletion_unsure'],
    ])
  }, 1_200_000)

  it('also with a card before the table, of the same record or of another type', async () => {
    await runAll('card', [
      ...['card: opened', 'card: typed', 'card: linked', 'card: put back'],
      ...['card: answered beside', 'card: written as it went', 'card: undo', 'card: redo'],
      ...['all is left', 'reload', 'other table', 'rights', 'box elsewhere', 'undo', 'redo'],
    ])
  }, 1_200_000)

  it('also while places are given other names, which the page may not have read yet', async () => {
    await runAll('places', [
      ...['place: typed', 'place: renamed', 'place: read', 'place: agreed', 'place: not read yet'],
      ...['problem place', 'not undone place_renamed', 'half a text', 'opened', 'reload'],
      ...['answer lost', 'card: typed', 'other table', 'undo', 'redo', 'old value', 'retry'],
    ])
  }, 1_200_000)
})
