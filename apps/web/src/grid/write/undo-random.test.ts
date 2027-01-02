import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import { valueAt } from './cell-spot.ts'
import {
  createClock,
  createServer,
  failure,
  newId,
  fieldsIn,
  PERSON,
  rig,
  ruleOf,
  settled,
  SPOTS,
  storeOn,
  UNDONE,
  VIEW,
  type AnySpot,
  type SpotName,
} from './test-writes.ts'
import { cardViewId } from './view-id.ts'
import { asCells, asChanges } from './test-window.ts'
import type { WriteView } from './write-state.ts'
import type { WriteStore } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// Decision 0029, sections 1 and 2, against a pile of values kept by hand: whatever happens on the way, in the end every
// cell has what it would have had, had each press and each value been done at once. Where somebody else has written
// meanwhile, or a press fell, less is known: then nothing of theirs is written over unseen, and what was typed last
// stands there or is asked about. In half of the worlds the size says what the material is, by a rule of the server
// (decision 0030): that is written, undone and done again with the size, as long as the person has typed nothing there.
// Records are opened as well, and deleted and brought back from a window (decision 0023, NK-3): none is deleted that the
// person has not said yes to, each time anew, and it comes back with all of it. And several cells of one are changed at
// once, in a window: they go back and come again together (NK-3 §4).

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
interface Change {
  readonly cell: string
  readonly from: Value
  readonly to: Value
}
interface Done extends Change {
  /** The record that was opened by it: `from` and `to` say whether it is there. */
  readonly opens?: string
  /** The same of one that a window has deleted, or brought back. */
  readonly moves?: string
  /** Of a window that has changed several cells at once: the others. */
  readonly also?: readonly Change[]
  /** That is on its way still: nothing is undone past it, nor is it itself. */
  readonly isComing?: true
  /** What a rule has made of the cell beside it. */
  readonly ruled?: Change | undefined
  /** When it was typed or done again, counted with the presses. */
  readonly at?: number
  /** What was drawn there when it was typed. */
  readonly over?: Value
  /** It has gone to the server once its value has gone so often. */
  readonly sentWith?: number
}
/** The card before the table (decision 0032): what is done there is in one order with what is done in the table. */
const CARD: WriteView = { ...VIEW, id: cardViewId(VIEW.id, VIEW.type) }
/** That of a linked record. */
const LINKED: WriteView = { ...VIEW, id: cardViewId(VIEW.id, 'linked'), type: 'linked' }
const CELLS: readonly SpotName[] = ['day', 'size', 'no', 'material']
const OTHERS: ReadonlySet<string> = new Set(['somebody else', ruleOf('somebody else')])
const RULED = 'of '
/**
 * Typed by the person, though it reads like the rule's, as when they type what is still shown there while the size is
 * undone: it is theirs from then on (decision 0030, section 4). So it is kept by hand; `textOf`: as it reads.
 */
const TYPED = 'typed: '
const asTyped = (value: Value): Value =>
  value?.startsWith(RULED) === true ? `${TYPED}${value}` : value
const textOf = (value: Value | undefined): Value =>
  value?.startsWith(TYPED) === true ? value.slice(TYPED.length) : (value ?? null)
/** Of the size: what the person has typed over it, a rule leaves alone. */
const byRule = (size: Value, material: Value): Value =>
  material === null || material.startsWith(RULED) ? `${RULED}${size ?? '-'}` : material
const cellOf = (record: string, spot: AnySpot): string => `${record} ${spot}`
const RECORDS = ['r0', 'r1', 'r2'] as const
/** Of what a window has asked for and nobody waits for there. */
const ON_ITS_WAY: readonly (string | undefined)[] = ['deleting', 'returning', 'changing']
const SAID_BY_ITSELF: ReadonlySet<string> = new Set(['none', 'deleting', 'returning', 'changing'])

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
  const hasRule = seed % 2 === 0
  if (hasRule) {
    server.rules.fill = ({ size }, { material = null }, ruled) => {
      if (size === undefined) return {}
      return {
        material: textOf(byRule(size, ruled.has('material') ? material : asTyped(material))),
      }
    }
    // What a rule had written comes back as it is for the size of today; what was typed there, as it was typed.
    server.rules.again = (spot, old, { size = null }, isRule) =>
      spot === 'material' && isRule ? byRule(size, old) : old
  }

  // --- the way to the server
  let isGood = false
  /** How often a value has gone to the server for a cell: what is typed over it then is a step of its own. */
  const sent = new Map<string, number>()
  const sentAs = (cell: string, value: Value): number =>
    sent.get(`${cell} ${JSON.stringify(textOf(value))}`) ?? 0
  const requests = new Set<string>()
  let going = 0
  let faults = 0
  /** Records whose opening has been sent, and has its answer. */
  const [asked_, there] = [new Set<string>(), new Set<string>()]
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
          expect(asked[1], 'it goes to a record of its own type').toBe(
            asked[2] === 'r2' ? LINKED.type : VIEW.type,
          )
          requests.add(asked[3].requestId)
          for (const [spot, value] of isAgain ? [] : Object.entries(fieldsIn(asked[3].changes)))
            sent.set(
              `${asked[2]} ${spot} ${JSON.stringify(value)}`,
              sentAs(`${asked[2]} ${spot}`, value) + 1,
            )
          return travel('write', () => server.update(...asked))
        },
        createRecord: async (...asked) => {
          const { id } = asked[2]
          asked_.add(id)
          const result = await travel('write', () => server.create(...asked))
          if (result.ok) there.add(id)
          return result
        },
        revertOperation: (...asked) => travel('undo', () => server.revert(...asked)),
      },
    }),
  )

  // Another order of its own: what the world does goes on as without the cards.
  const hands = randomOf(seed ^ 0x5bd1e995)
  /** Where something is typed into the record; one of them is only ever opened from another record. */
  const placeOf = (record: string): WriteView =>
    record === 'r2' ? LINKED : hands() < 0.4 ? CARD : VIEW
  /** Where the keys are pressed. */
  const pressedIn = (): WriteView => [VIEW, VIEW, CARD, LINKED][Math.floor(hands() * 4)] ?? VIEW

  // --- by hand
  const values = new Map<string, Value>()
  for (const id of RECORDS) {
    values.set(`${id} @`, 'there')
    for (const spot of CELLS)
      values.set(cellOf(id, spot), server.records.get(id)?.fields[spot] ?? null)
  }
  let done: readonly Done[] = []
  let undone: readonly Done[] = []
  /** By record: when a press had to wait in its line last. */
  const heldAt = new Map<string, number>()
  let turns = 0
  /** To be done again by a press that has to wait: typed over until then, the two are one step (decision 0029). */
  const comingAgain = new Set<string>()
  /** Something has happened after which nobody can say more than that nothing is lost. */
  let isBlurred = others
  const pressedAfter = new Set<string>()
  const last = new Map<string, Value>()
  /** Cells in which they last typed what was shown there, while an undoing of it waited. */
  const shownAgain = new Set<string>()
  /** By cell: what the person saw there when they typed. */
  const seenWhen = new Map<string, Set<string>>()

  let page: ReadonlyMap<string, SeenRow> = new Map(
    server.rows().map((row) => [row.id, row] as const),
  )
  store.saw(VIEW, server.rows(), store.turn())
  const rowNow = (record: string): SeenRow => {
    const blank = { id: record, version: -1, key: null, closed: [], values: {} }
    const row = store.seen().rowOf(page.get(record) ?? blank, VIEW.id)
    // Read by nobody since the rights have changed: the list that comes then has it.
    if (row.version < 0) return server.rows().find(({ id }) => id === record) ?? row
    return row
  }
  /** After what was done in the card the list is asked for once more: a window goes by the row it finds there. */
  const renewed = (record: string): void => {
    if (!others && !store.seen().unsettled.has(record)) store.saw(VIEW, server.rows(), store.turn())
  }
  const drawn = (record: string, spot: SpotName): Value => {
    if (isStillToGo(record, spot))
      return (store.seen().cellAt(record, SPOTS[spot])?.value ?? null) as Value
    return (valueAt(rowNow(record).values, SPOTS[spot]) ?? null) as Value
  }
  /** It waits for its answer, or for its turn; not one that is only listed. */
  const isStillToGo = (record: string, spot: SpotName): boolean => {
    const cell = store.seen().cellAt(record, SPOTS[spot])
    return cell !== undefined && cell.state !== 'refused' && cell.state !== 'asked'
  }
  const waits = (): boolean => store.seen().undoIn(VIEW.id).now !== null
  const isSent = ({ cell, to, sentWith = 0 }: Done): boolean => sentAs(cell, to) >= sentWith
  let serial = 0

  /** Opened by this person, whether it is there or not. */
  let own: readonly string[] = []
  const deleted = (id: string): boolean => values.get(`${id} @`) === null
  const open = (): void => {
    serial += 1
    const [id, no] = [`n${String(serial)}`, `N${String(serial)}`]
    count('opened')
    own = [...own, id]
    for (const spot of CELLS) values.set(cellOf(id, spot), spot === 'no' ? no : null)
    values.set(`${id} @`, 'there')
    store.create({ view: VIEW, record: id }, [{ spot: SPOTS.no, text: no, value: no }])
    ;[done, undone] = [[...done, { cell: `${id} @`, from: null, to: 'there', opens: id }], []]
  }
  /** Before its opening is sent a value would be a part of that; into one that is deleted nothing can be typed. */
  const canType = (id: string): boolean =>
    (there.has(id) || !own.includes(id)) &&
    !deleted(id) &&
    !store.seen().deleted.has(id) &&
    // no list has shown it since the rights have changed: it is on no screen
    rowNow(id).version >= 0
  const someRecord = (): string | undefined => oneOf([...RECORDS, ...own].filter(canType))

  const type = (
    record: string | undefined = someRecord(),
    spot: SpotName = oneOf(CELLS),
    wanted?: 'something' | 'nothing',
  ): void => {
    if (record === undefined || !canType(record)) return
    const cell = cellOf(record, spot)
    const now = drawn(record, spot)
    serial += 1
    // Also what is still shown there, and nothing at all.
    const luck = wanted === undefined ? random() : wanted === 'nothing' ? 0.2 : 1
    const isUndoing = store.seen().mayChange(record)
    // Also the cell that goes back with it: what is typed there is sent, whatever it is.
    const wasUndoing =
      store.seen().isUndoing(record, SPOTS[spot]) ||
      (hasRule && spot === 'material' && store.seen().isUndoing(record, SPOTS.size))
    const something = `v${String(serial)}`
    const drawnOne = luck < 0.15 ? now : luck < 0.25 && spot !== 'no' ? null : something
    // The same beside something of that record that waits is a step until it is known to change nothing; where a rule
    // is still to write something else there, it does.
    const isWaiting = isUndoing || store.seen().unsettled.has(record)
    const isOther = now !== textOf(values.get(cell)) && !isUndoing
    // With no size on its way what is shown there is all there is, also where less is known here: the same once more is
    // no change, and leaves it to the rule (decision 0030, section 2).
    const isRuled = isOther && spot === 'material' && isStillToGo(record, 'size')
    if (!isBlurred)
      expect(isOther, `${cell} is drawn otherwise, and no rule is to write there`).toBe(isRuled)
    const isPassing = drawnOne === now && isWaiting !== wasUndoing && !isRuled && !others
    const value = isPassing ? something : drawnOne
    if (isRuled && value === now) count('the same before a rule has written')
    // Over a value of their own they have seen also what was there before that one.
    const passed = seenWhen.get(`${cell} ${JSON.stringify(now)}`) ?? []
    const before_ = seenWhen.get(`${cell} ${JSON.stringify(value)}`) ?? []
    seenWhen.set(
      `${cell} ${JSON.stringify(value)}`,
      new Set([...before_, ...passed, JSON.stringify(now)]),
    )
    // Of the same value those that were typed before it go first.
    const isTwice = (one: Done): boolean => one.cell === cell && textOf(one.to) === value
    const ahead = done.filter((one) => isTwice(one) && !isSent(one)).length
    const sentWith = sentAs(cell, value) + 1 + ahead
    const couldRedo = store.seen().undoIn(VIEW.id).canRedo
    store.write(
      { view: placeOf(record), record, spot: SPOTS[spot], row: rowNow(record) },
      { text: value ?? '', value },
    )
    if (value !== now || wasUndoing || (isRuled && !others)) {
      last.set(cell, value)
      pressedAfter.delete(cell)
    } else if (last.get(cell) !== value) last.delete(cell)
    if (wasUndoing && value === now) {
      count('the same while it is undone')
      shownAgain.add(cell)
    } else shownAgain.delete(cell)
    // --- by hand
    const at = (turns += 1)
    if (!waits()) comingAgain.clear()
    if (comingAgain.has(cell)) isBlurred = true
    const before = values.get(cell) ?? null
    if (value === textOf(before)) {
      // No step; whether it takes away what could be done again hangs on whether it had to be sent.
      if (couldRedo && !store.seen().undoIn(VIEW.id).canRedo) undone = []
      const own = done.findLast((one) => one.cell === cell)
      // Behind an undoing in the record it waits as well, and is the first to be undone until its turn comes.
      const isBehind = isUndoing && (heldAt.get(record) ?? 0) > (own?.at ?? 0)
      if (last.has(cell)) isBlurred ||= (done.at(-1)?.cell !== cell || isBehind) && waits()
      // The same once more over one that was not sent: that is the last thing done now.
      if (own !== undefined && !isSent(own) && textOf(own.to) === value)
        done = [...done.filter((one) => one !== own), own]
      return
    }
    undone = []
    const to = asTyped(value)
    values.set(cell, to)
    const own = done.findLast((one) => one.cell === cell)
    // It takes the place of one that was not sent, unless something of the record was typed or pressed in between,
    // or it is back to what stood there: then each is a step of its own.
    const isPassed =
      own !== undefined &&
      ((isUndoing && (heldAt.get(record) ?? 0) > (own.at ?? 0)) ||
        done.slice(done.indexOf(own) + 1).some((one) => one.cell.startsWith(`${record} `)))
    const isAlone = own !== undefined && !isPassed && !isSent(own)
    // What stands there with an undoing that waits nobody knows yet, where a rule has written: only what was drawn.
    if (isAlone && (textOf(own.from) === value) !== (own.over === value)) isBlurred = true
    // So it is where the size has its answer since, and its undoing has not: under what they typed stands the rule's.
    // Without a request of its own the first of the two is lost with the second, which changes nothing by then: a
    // deviation that is known (decision 0030, 4a, the second one), and none of what stands there in the end.
    const isUnsure = isAlone && isUndoing && hasRule && spot === 'material'
    const under = (valueAt(rowNow(record).values, SPOTS[spot]) ?? null) as Value
    if (isUnsure && (textOf(own.from) === value) !== (under === value)) {
      count('typed over what goes back')
      isBlurred = true
    }
    const isOver = isAlone && own.to === before && textOf(own.from) !== value
    const ruled = ruledBy(record, spot, value, isOver ? own.ruled : undefined)
    if (isPassed && !isSent(own)) count('typed again behind others')
    if (isOver) {
      count('typed over')
      done = [
        ...done.filter((one) => one !== own),
        { cell, from: own.from, to, ruled, at, sentWith, over: own.over ?? null },
      ]
    } else done = [...done, { cell, from: before, to, ruled, at, sentWith, over: now }]
  }
  /** What the rule makes of a size, by hand; `before`: of the size that this one takes the place of. */
  const ruledBy = (
    record: string,
    spot: SpotName,
    value: Value,
    before: Change | undefined,
  ): Change | undefined => {
    if (!hasRule || spot !== 'size') return undefined
    const cell = cellOf(record, 'material')
    const from = values.get(cell) ?? null
    const to = byRule(value, from)
    values.set(cell, to)
    // Emptied before that, it is the rule's again.
    if (to !== from) last.delete(cell)
    if (to !== from) count('by rule')
    return to === from ? before : { cell, from: before === undefined ? from : before.from, to }
  }
  /** It goes back with its size, or comes again, unless the person has typed something there. */
  const withRuled = (one: Done, way: 'undo' | 'redo'): Done => {
    if (one.ruled === undefined) return one
    const { cell, from, to } = one.ruled
    const [stood, stands] = way === 'undo' ? [to, from] : [from, to]
    if ((values.get(cell) ?? null) !== stood) return { ...one, ruled: undefined }
    values.set(cell, stands)
    count(`${way} by rule`)
    return one
  }
  /** The records they have said yes to, as long as nothing has come of it. */
  let agreed: readonly string[] = []
  /** So many of the deletions were looked at. */
  let looked = 0
  const pressedAnywhere = (): void => {
    for (const id of [...RECORDS, ...own])
      for (const spot of CELLS) pressedAfter.add(cellOf(id, spot))
  }
  const press = (way: 'undo' | 'redo'): void => {
    const pile = way === 'undo' ? done : undone
    const one = pile.at(-1)
    // Of a row that is not saved nothing is undone: that is tested by itself.
    const [record = ''] = (one?.cell ?? '').split(' ')
    const isOpening = one?.opens !== undefined
    if (own.includes(record) && !(isOpening ? asked_ : there).has(record)) return
    const wasWaiting = waits()
    // What they undid before is not done again either, once they have asked for this.
    const coming = done.at(-1)
    if (coming?.isComing === true && (way === 'undo' || one === undefined)) {
      const before = store.seen()
      store[way](pressedIn())
      const { question, notice, canUndo } = store.seen().undoIn(VIEW.id)
      if (question !== null) {
        expect(isBlurred, 'asked instead of told that it is on its way').toBe(true)
        answerIt(question.id, question.record)
      }
      if (isBlurred) {
        pressedAnywhere()
        return
      }
      count('pressed on the way')
      expect([canUndo, store.seen().unsaved]).toEqual([true, before.unsaved])
      if (!wasWaiting) expect(ON_ITS_WAY).toContain(notice?.stayed?.code)
      return
    }
    const isWhole = isOpening || one?.moves !== undefined
    const isDeleting = isWhole && (way === 'undo' ? one.from : one.to) === null
    if (isDeleting && !agrees(record, way)) return
    if (wasWaiting) count('pressed while one waits')
    if (one !== undefined) pressedAfter.add(one.cell)
    for (const { cell } of one?.also ?? []) pressedAfter.add(cell)
    if (one?.ruled !== undefined) pressedAfter.add(one.ruled.cell)
    if (isBlurred) pressedAnywhere()
    if (!isDeleting) store[way](pressedIn())
    turns += 1
    if (waits()) heldAt.set(record, turns)
    // Where less is known it may be another step than the one that is thought of here.
    const { question } = store.seen().undoIn(VIEW.id)
    if (question !== null) {
      expect(isBlurred, 'asked instead of undone').toBe(true)
      answerIt(question.id, question.record)
    }
    if (one === undefined) {
      if (!isBlurred && !waits())
        expect(store.seen().undoIn(VIEW.id).notice?.stayed?.code).toBe('none')
      return
    }
    count(way)
    if (way === 'undo') {
      done = done.slice(0, -1)
      undone = [...undone, withRuled(one, way)]
      values.set(one.cell, one.from)
      for (const { cell, from } of one.also ?? []) values.set(cell, from)
    } else {
      undone = undone.slice(0, -1)
      done = [...done, { ...withRuled(one, way), at: turns }]
      if (waits()) comingAgain.add(one.cell)
      values.set(one.cell, one.to)
      for (const { cell, to } of one.also ?? []) values.set(cell, to)
    }
  }
  /** The question comes at once, and only "yes" does anything. */
  const agrees = (record: string, way: 'undo' | 'redo'): boolean => {
    const before = server.moves.length
    store[way](pressedIn())
    const { question } = store.seen().undoIn(VIEW.id)
    expect(server.moves).toHaveLength(before)
    // Another step than the one that is thought of here was undone, or done again.
    if (question === null && isBlurred) {
      pressedAnywhere()
      return false
    }
    if (!isBlurred) expect(question?.record, 'nobody was asked').toBe(record)
    return answerIt(question?.id ?? '', question?.record ?? '')
  }
  const answerIt = (id: string, record: string): boolean => {
    const isYes = below(4) !== 0
    if (isYes) agreed = [...agreed, record]
    count(isYes ? 'deleted' : 'not deleted')
    store.answer(id, isYes)
    return isYes
  }
  // --- a window, which asks the server itself
  const dice = randomOf(seed + 700_000)
  const diceBelow = (n: number): number => Math.floor(dice() * n)
  const late = randomOf(seed + 900_000)
  /** The same request until there is an answer; null: they do not wait any longer, and it may yet be done. */
  async function answerTo<T>(work: () => Promise<ApiResult<T>>): Promise<ApiResult<T> | null> {
    for (let tries = 0; tries < 6; tries += 1) {
      await clock.pass(diceBelow(800))
      const luck = dice()
      if (luck < 0.15) {
        if (late() > 0.5) continue
        clock.after(Math.floor(late() * 6000), () => {
          const before = server.moves.length
          void work()
          if (server.moves.length > before) count('window: done late')
        })
        return null
      }
      const result = await work()
      await clock.pass(diceBelow(800))
      if (luck > 0.3) return result
      count('window: answer lost')
      if (dice() < 0.1) return null
    }
    return null
  }
  const moved = (record: string, isThere: boolean): void => {
    const [from, to] = isThere ? [null, 'there'] : ['there', null]
    values.set(`${record} @`, to)
    const now = { cell: `${record} @`, from, to, moves: record }
    // Where they left it, and nothing of what they have undone since is lost by it.
    if (done.some(({ isComing }) => isComing))
      done = done.map((one) => (one.isComing === true ? now : one))
    else [done, undone] = [[...done, now], []]
  }
  const notMoved = (): void => {
    done = done.filter(({ isComing }) => isComing !== true)
  }
  /** Of its own as well: whatever else happens does not hang on whether something is changed in a window. */
  const changes = randomOf(seed + 1_300_000)
  /** Its own dice: the worlds in which nobody leaves a window stay what they were. */
  const meanwhile = randomOf(seed + 1_100_000)
  /** They have left it before the answer, and go on: they press, and type into other records. */
  const goOn = async (record: string): Promise<void> => {
    count('window: left on the way')
    const cell = `${record} @`
    ;[done, undone] = [[...done, { cell, from: null, to: null, moves: record, isComing: true }], []]
    for (let i = Math.floor(meanwhile() * 5); i > 0; i -= 1) {
      const luck = meanwhile()
      if (luck < 0.35) press('undo')
      else if (luck < 0.6) press('redo')
      else {
        const other = RECORDS.find((id) => id !== record && canType(id))
        if (other !== undefined) {
          type(other, 'day', 'something')
          count('typed on the way')
        }
      }
      await clock.pass(Math.floor(meanwhile() * 600))
    }
  }
  const deleteIt = async (record: string): Promise<void> => {
    // What the person has typed is written first; a press is not kept until then.
    if (store.seen().heldFrom(record) !== null) {
      count('window: held')
      return
    }
    const isSettled = CELLS.every((spot) => {
      const isDrawn = store.seen().cellAt(record, SPOTS[spot]) !== undefined
      return !isDrawn && !store.seen().isUndoing(record, SPOTS[spot])
    })
    expect(isSettled, `${record} is not settled`).toBe(true)
    renewed(record)
    let { version } = rowNow(record)
    for (let presses = 0; presses < 2; presses += 1) {
      const asked = store.turn()
      const frame = { requestId: newId(), person: PERSON, columns: VIEW.columns, version }
      const from = { view: VIEW, record, request: frame.requestId }
      // They go to another page before the answer: that it is not known yet is said at once.
      const isLeft = dice() < 0.2
      if (isLeft) {
        store.removed({ ...from, operation: null, found: 'under_way' }, asked)
        await goOn(record)
      }
      const result = await answerTo(() => {
        const before = server.moves.length
        const answer = server.erase('', '', record, frame)
        if (server.moves.length > before) agreed = [...agreed, record]
        return answer
      })
      if (result?.ok === true) {
        count(isLeft ? 'window: deleted after they left' : 'window: deleted')
        store.removed({ ...from, operation: result.data.operationId }, asked)
        moved(record, false)
        return
      }
      if (result === null) {
        count('window: unsure')
        store.removed({ ...from, operation: null }, asked)
        notMoved()
        isBlurred = true
        return
      }
      expect(others || isBlurred, result.error.code).toBe(true)
      notMoved()
      if (isLeft) store.notRemoved(from, asked)
      if (result.error.code === 'record_deleted') store.foundDeleted(record)
      if (result.error.code !== 'version_conflict') return
      version = result.error.recordRefusal?.now?.version ?? 0
    }
  }
  /** Several cells at once; a clash is shown, and they press once more over what they see then. */
  const changeIt = async (record: string): Promise<void> => {
    if (store.seen().heldFrom(record) !== null) {
      count('window: held')
      return
    }
    const spots = CELLS.filter((spot) => spot === 'day' || (spot !== 'material' && changes() < 0.5))
    const wanted = spots.map((spot) => [spot, `w${String((serial += 1))}`] as const)
    renewed(record)
    let { version } = rowNow(record)
    let before = new Map(spots.map((spot) => [spot, drawn(record, spot)] as const))
    for (let presses = 0; presses < 2; presses += 1) {
      for (const [spot, value] of wanted) {
        const key = `${cellOf(record, spot)} ${JSON.stringify(value)}`
        const now = JSON.stringify(before.get(spot) ?? null)
        const passed = seenWhen.get(`${cellOf(record, spot)} ${now}`) ?? []
        seenWhen.set(key, new Set([...(seenWhen.get(key) ?? []), ...passed, now]))
      }
      const asked = store.turn()
      const request = newId()
      const from = { view: VIEW, record, request }
      const body = {
        ...{ requestId: request, person: PERSON, columns: VIEW.columns, version },
        changes: asChanges(Object.fromEntries(wanted)),
      }
      const isLeft = changes() < 0.25
      if (isLeft) {
        store.changed({ ...from, became: { is: 'under_way' } }, asked)
        await goOn(record)
      }
      const result = await answerTo(() => server.update('', '', record, body))
      if (result?.ok === true) {
        const { operationId: operation, record: row, warnings } = result.data
        const cells = asCells(Object.fromEntries(wanted), Object.fromEntries(before))
        const written = { operation, row, warnings, over: version, cells }
        store.changed({ ...from, became: { is: 'written', ...written } }, asked)
        count(isLeft ? 'window: changed after they left' : 'window: changed')
        changedByHand(record, wanted)
        return
      }
      if (result === null) {
        count('window: unsure')
        store.changed({ ...from, became: { is: 'unsure' } }, asked)
        notMoved()
        // Whether it stands there nobody knows, and it may yet come.
        for (const [spot] of wanted) last.delete(cellOf(record, spot))
        if (hasRule) last.delete(cellOf(record, 'material'))
        isBlurred = true
        return
      }
      expect(others || isBlurred, result.error.code).toBe(true)
      notMoved()
      if (isLeft) store.changed({ ...from, became: { is: 'not_changed' } }, asked)
      if (result.error.code === 'record_deleted') store.foundDeleted(record)
      const now = result.error.recordRefusal?.now
      if (now === undefined || isLeft) return
      version = now.version
      before = new Map(
        spots.map((spot) => [spot, (valueAt(now.values, SPOTS[spot]) ?? null) as Value]),
      )
      count('window: over what somebody else has written')
    }
  }
  const changedByHand = (
    record: string,
    wanted: readonly (readonly [SpotName, string])[],
  ): void => {
    let ruled: Change | undefined
    const all = wanted.map(([spot, to]): Change => {
      const cell = cellOf(record, spot)
      const from = values.get(cell) ?? null
      values.set(cell, to)
      last.set(cell, to)
      pressedAfter.delete(cell)
      shownAgain.delete(cell)
      if (spot === 'size') ruled = ruledBy(record, spot, to, undefined)
      return { cell, from, to }
    })
    const [first, ...also] = all
    if (first === undefined) return
    const now: Done = { ...first, also, ruled }
    // Where they left it, as with one that was deleted.
    if (done.some(({ isComing }) => isComing))
      done = done.map((one) => (one.isComing === true ? now : one))
    else [done, undone] = [[...done, now], []]
  }
  const bringBack = async (record: string): Promise<void> => {
    const asked = store.turn()
    const frame = { requestId: newId(), person: PERSON, columns: VIEW.columns }
    const from = { view: VIEW, record, request: frame.requestId }
    const isLeft = meanwhile() < 0.3
    if (isLeft) {
      store.restored({ ...from, operation: null, row: null, found: 'under_way' }, asked)
      await goOn(record)
    }
    const result = await answerTo(() => server.bringBack('', '', record, frame))
    if (result !== null && !result.ok) {
      expect(others || isBlurred, result.error.code).toBe(true)
      if (isLeft) store.notReturned(from, asked)
      notMoved()
      return
    }
    const { operationId: operation, record: row } = result?.data ?? {
      ...{ operationId: null, record: null },
    }
    store.restored({ ...from, operation, row }, asked)
    if (result === null) {
      notMoved()
      isBlurred = true
    } else moved(record, true)
    if (isLeft && result !== null) count('window: brought back after they left')
    count(result === null ? 'window: unsure' : 'window: brought back')
  }
  /** Somebody else brings it back between, and both are undone: only the last one brings it back. */
  const deleteTwice = async (record: string): Promise<void> => {
    await deleteIt(record)
    if (server.records.get(record)?.isDeleted !== true) return
    server.backByOther(record)
    showNow()
    await deleteIt(record)
    count('window: once more')
    for (let i = 0; i < 2; i += 1) {
      press('undo')
      await clock.pass(2000)
    }
  }
  /** One after the other from the same window: the last of them is the first to go again. */
  const bothBack = async (here: readonly string[]): Promise<void> => {
    const at = diceBelow(here.length - 1)
    const two = here.slice(at, at + 2)
    for (const id of two) await deleteIt(id)
    const isInBin = (id: string): boolean =>
      server.records.get(id)?.isDeleted === true && store.seen().heldFrom(id) === null
    if (!two.every(isInBin)) return
    for (const id of two) await bringBack(id)
    count('window: two back')
  }
  const inWindow = async (): Promise<void> => {
    if (others && dice() < 0.2) {
      const record = RECORDS[diceBelow(RECORDS.length)] ?? 'r0'
      if (server.records.get(record)?.isDeleted === true) server.backByOther(record)
      else server.remove(record)
      return
    }
    // One that a press is still to delete or to bring back is not theirs to choose now.
    const all = [...RECORDS, ...own.filter((id) => there.has(id))]
    const gone = all.filter((id) => deleted(id) && server.records.get(id)?.isDeleted === true)
    const back = gone.filter((id) => store.seen().heldFrom(id) === null)
    // One that somebody else has brought back is deleted once more, though by hand it is still gone.
    const isShown = (id: string): boolean =>
      canType(id) || (others && !store.seen().deleted.has(id) && rowNow(id).version >= 0)
    const here = all.filter((id) => isShown(id) && server.records.get(id)?.isDeleted !== true)
    if (others && dice() < 0.2) {
      const record = here[diceBelow(here.length)]
      if (record !== undefined) await deleteTwice(record)
      return
    }
    if (here.length > 1 && dice() < 0.15) {
      await bothBack(here)
      return
    }
    const [from, work] = back.length > 0 && dice() < 0.5 ? [back, bringBack] : [here, deleteIt]
    const record = from[diceBelow(from.length)]
    if (record !== undefined) await work(record)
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

  /** It stood there, and since then only somebody else has written over it: no undoing, and no rule after one. */
  const isTheirsSince = (record: string, spot: SpotName, value: Value): boolean => {
    const all = server.commits.filter((one) => one.record === record && one.spot === spot)
    const at = all.findLastIndex((one) => one.value === value)
    const stood = at !== -1 || (all[0]?.before ?? null) === value
    return stood && all.slice(at + 1).every(({ by }) => OTHERS.has(by))
  }

  function check(): void {
    const by = new Map<string, string>()
    for (const { record, spot, value, before, by: who } of server.commits) {
      const cell = cellOf(record, spot)
      const isTheirs = OTHERS.has(by.get(cell) ?? '')
      if (isTheirs && who === PERSON) {
        const seen = seenWhen.get(`${cell} ${JSON.stringify(value)}`)
        expect(seen, `${cell}: ${String(value)} over ${String(before)}`).toContain(
          JSON.stringify(before),
        )
      }
      // The server leaves what somebody else has written: only what this person had there goes back.
      if (who === UNDONE) expect(isTheirs, `${cell} was undone over theirs`).toBe(false)
      by.set(cell, who)
    }
    const deletions = server.moves.filter((one) => one.endsWith(' deleted'))
    for (const move of deletions.slice(looked)) {
      const at = agreed.indexOf(move.split(' ')[0] ?? '')
      expect(at, `${move}, and nobody has said so`).not.toBe(-1)
      agreed = agreed.toSpliced(at, 1)
    }
    looked = deletions.length
    // Nothing of what they have pressed is still to come: a yes that was refused stands for no other deletion.
    if (!waits()) agreed = []
    const { notice, question } = store.seen().undoIn(VIEW.id)
    expect(question, 'a question by itself').toBeNull()
    if (notice?.instead !== undefined) {
      count(notice.instead.isKnown ? 'of the rule' : 'of whom nobody knows')
      expect(isBlurred, 'something else came back by itself').toBe(true)
    }
    if (notice?.stayed != null && !SAID_BY_ITSELF.has(notice.stayed.code)) {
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
        (one) => one.record === record && one.spot === spot && !OTHERS.has(one.by),
      )
      const isWritten =
        (mine?.value ?? null) === value || server.records.get(record)?.fields[spot] === value
      // The undoing fell: what they typed was there already, and has changed nothing.
      const isNoChange = shownAgain.has(cell) && isTheirsSince(record, spot, value)
      const isKept = isThere || isWritten || isNoChange
      expect(isKept, `${String(value)} in ${cell} is lost`).toBe(true)
    }
  }

  const byOther = (record: string, spot: 'day' | 'size'): void => {
    // What was typed stands there already and nothing waits: they write over it, and it was not lost on the way.
    for (const name of CELLS) {
      const cell = cellOf(record, name)
      const stands = server.records.get(record)?.fields[name] ?? null
      const isSettled = store.seen().cellAt(record, SPOTS[name]) === undefined
      if (isSettled && last.get(cell) === stands) last.delete(cell)
    }
    server.byOther(record, { [spot]: `o${String((serial += 1))}` })
  }
  /** What comes together too seldom by itself. */
  const beside = async (): Promise<void> => {
    const record = oneOf(RECORDS)
    if (!canType(record)) return
    if (!others) {
      // Emptied last, the cell is empty in the end; the first is on its way, and the others wait for it.
      await clock.pass(3000)
      type(record, 'day', 'something')
      type(record, 'material', 'something')
      type(record, 'size', 'something')
      type(record, 'material', 'nothing')
      return
    }
    type(record, 'size', 'something')
    type(record, 'material', 'something')
    await clock.pass(2000)
    byOther(record, 'size')
    press('undo')
    await clock.pass(1000)
  }

  /** A text is linked on many records: whatever they press, nothing older is undone until that is. */
  const linkMany = (): void => {
    const link = { id: newId(), view: VIEW.id }
    store.bound(link, true)
    // As after anything that was done: what was undone before it is not done again.
    undone = []
    const before = [server.commits.length, server.moves.length, store.seen().unsaved]
    for (const way of ['undo', 'redo', 'undo'] as const) {
      store[way](pressedIn())
      const { notice, canUndo, canRedo, question } = store.seen().undoIn(VIEW.id)
      expect([canUndo, canRedo, question]).toEqual([true, false, null])
      if (way === 'undo') expect(notice?.stayed?.code).toBe('bound')
    }
    expect([server.commits.length, server.moves.length, store.seen().unsaved]).toEqual(before)
    store.bound(link, false)
    count('many linked')
  }

  /** Of its own: what else happens does not hang on it. */
  const opens = randomOf(seed + 500_000)
  const links = randomOf(seed + 700_000)
  const hasLinks = !FALLEN.some((one) => one.seed === seed && one.others === others)
  const step = async (): Promise<void> => {
    const luck = random()
    if (dice() < 0.07) await inWindow()
    if (hasLinks && links() < 0.02) linkMany()
    if (changes() < 0.05) {
      const record = [...RECORDS, ...own][Math.floor(changes() * (RECORDS.length + own.length))]
      if (record !== undefined && canType(record)) await changeIt(record)
    }
    if (hasRule && random() < 0.03) await beside()
    else if (opens() < 0.06) open()
    else if (luck < 0.35) type()
    else if (luck < 0.55) press('undo')
    else if (luck < 0.7) press('redo')
    else if (luck < 0.76) readAll()
    else if (luck < 0.8) {
      count('rights')
      store.forgetRead()
      look += 1
      showNow()
    } else if (luck < 0.86 && others) {
      byOther(oneOf(RECORDS), oneOf(['day', 'size'] as const))
    } else if (luck < 0.86) {
      // in a cell that this person does not touch
      const record = oneOf(RECORDS)
      server.byOther(record, { heat: `o${String((serial += 1))}` })
      isBlurred ||= store.seen().unsaved > 0 || undone.length > 0
      // One that was brought back is not deleted again once somebody else has written into it.
      isBlurred ||= done.some(({ moves }) => moves === record)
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
      // Dropped below, it would only look as if it was lost.
      if (!isBlurred) expect(store.seen().problems).toEqual([])
      for (const { id, trouble, record, cells } of store.seen().problems) {
        if (trouble?.asks !== undefined) {
          count('asked')
          // theirs stays
          for (const cell of [...last.keys()]) pressedAfter.add(cell)
        }
        // Typed into one that was deleted, as it turned out: it is in the list, and is left there.
        if (trouble?.code === 'record_gone') {
          count('typed into a deleted one')
          for (const { spot } of cells)
            for (const name of CELLS)
              if (SPOTS[name].field === spot.field) pressedAfter.add(cellOf(record, name))
        }
        store.drop(id)
      }
      if (store.seen().unsaved === 0) break
    }
    expect(store.seen().unsaved).toBe(0)
    check()
    if (isBlurred) return
    count('whole')
    for (const id of [...RECORDS, ...own]) {
      expect(server.records.get(id)?.isDeleted === true, `${id} deleted`).toBe(deleted(id))
      expect(store.seen().deleted.has(id), `${id} is drawn so`).toBe(deleted(id))
    }
    for (const [cell, value] of values) {
      const [record, spot] = cell.split(' ') as [string, SpotName]
      if (!CELLS.includes(spot)) continue
      expect(server.records.get(record)?.fields[spot] ?? null, cell).toBe(textOf(value))
      if (!deleted(record))
        expect(drawn(record, spot), `${cell} as it is drawn`).toBe(textOf(value))
    }
    const { canUndo, canRedo } = store.seen().undoIn(VIEW.id)
    expect([canUndo, canRedo]).toEqual([done.length > 0, undone.length > 0])
    // and all the way back
    while (done.length > 0) {
      press('undo')
      await clock.pass(1000)
      check()
    }
    for (const id of own) expect(server.records.get(id)?.isDeleted, `${id} back`).toBe(true)
    for (const id of RECORDS)
      expect(server.records.get(id)?.isDeleted ?? false, `${id} back`).toBe(false)
    for (const [cell, value] of values) {
      const [record, spot] = cell.split(' ') as [string, SpotName]
      if (!CELLS.includes(spot)) continue
      expect(server.records.get(record)?.fields[spot] ?? null, `${cell} back`).toBe(textOf(value))
    }
  }
  return { step, finish, counts }
}

/** More of them, from another number on: UNDO_RUNS=20000 UNDO_FROM=1000 */
const RUNS = Number(process.env['UNDO_RUNS'] ?? 800)
const FROM = Number(process.env['UNDO_FROM'] ?? 1)
/** Each has fallen once, out of the first ones: they always go along. By which of the two worlds it was. */
const FALLEN: readonly { readonly seed: number; readonly others: boolean }[] = [
  // typed what the rule had written and an undoing was taking away, typed over it, and undid both
  { seed: 11_122, others: false },
  // emptied once more a cell that waited before a size, while the undoing of the size waited, and that fell
  { seed: 3628, others: false },
  // changed the size in a window, which they closed before the answer; typed what the rule had made of it, and one more
  { seed: 404, others: false },
  // typed over what an undoing before it was to bring: only what waits behind the first one counts
  { seed: 19_162, others: false },
  // typed a number while the record was to go and come again, and a list had it before the answer: asked for nothing
  { seed: 202_247, others: false },
  // typed the same once more while something else of the record was still to be undone, and pressed on it
  { seed: 905_749, others: false },
  // typed beside a size that was still to be undone, and emptied it again before that was sent: no step is left of it
  { seed: 48_508, others: false },
  // typed a number in the table, whose list was from before an undoing in the card that was answered the second time
  { seed: 89_112, others: false },
  // the same, where the rights had changed before the undoing was sent, and no row was known
  { seed: 90_491, others: false },
  // typed the size in the card, saw in the list what somebody else had written, and typed over the rule's while it went back
  { seed: 142_536, others: false },
  // typed the number that stood there before, over one of theirs the list had not shown, in a record somebody had deleted
  { seed: 184_319, others: true },
]
/** The longer it goes on, the likelier something happens after which less is known: every third one is short. */
const stepsOf = (seed: number): number => (seed % 3 === 0 ? 12 : 40)

describe('undone and done again, whatever happens on the way', () => {
  it.each([
    [
      false,
      [
        'whole',
        'undo answer lost',
        'undo busy',
        'typed over',
        'rights',
        'typed again behind others',
      ],
    ],
    [true, ['changed', 'asked', 'undo', 'redo', 'of the rule']],
  ] as const)(
    'every cell has in the end what it would have had at once (others type as well: %s)',
    async (others, needed) => {
      const all: Record<string, number> = {}
      const seeds = Array.from({ length: RUNS }, (_, at) => FROM + at)
      const before = FALLEN.filter((one) => one.others === others).map(({ seed }) => seed)
      for (const seed of new Set([...before, ...seeds])) {
        const { step, finish, counts } = world(seed, others)
        try {
          for (let i = 0; i < stepsOf(seed); i += 1) await step()
          await finish()
        } catch (error) {
          throw new Error(`seed ${String(seed)}`, { cause: error })
        }
        for (const [name, n] of Object.entries(counts)) all[name] = (all[name] ?? 0) + n
      }
      // A few of them alone need not come across everything.
      if (RUNS < 800) return
      const ruled = ['by rule', 'undo by rule', 'redo by rule']
      for (const name of [
        ...[...needed, ...ruled],
        ...['pressed while one waits', 'the same while it is undone'],
        ...['opened', 'deleted', 'not deleted'],
        ...['window: deleted after they left', 'window: brought back after they left'],
        'typed on the way',
        ...['window: deleted', 'window: brought back', 'window: held', 'window: answer lost'],
        ...['window: two back', 'window: done late'],
        ...['window: changed', 'window: changed after they left', 'many linked'],
        ...(others
          ? ['window: once more', 'window: over what somebody else has written']
          : ['pressed on the way']),
      ])
        expect(all[name] ?? 0, name).toBeGreaterThan(20)
    },
    600_000,
  )
})
