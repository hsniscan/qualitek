import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { RecordFieldError } from '../api/record-refusals.ts'
import type { ReadRecord, RecordChange, WroteRecord } from '../api/records-client.ts'
import {
  changesOf,
  idsOf,
  plainOf,
  spotKey,
  valueAt,
  withValueAt,
  type SpotValue,
} from '../grid/write/cell-spot.ts'
import type { StepCell } from '../grid/write/steps.ts'
import type { Waits } from '../grid/write/asked.ts'
import type { Became, WindowChange } from '../grid/write/window-change.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { WriteView } from '../grid/write/write-state.ts'
import { pathOf } from '../grid/marks/marks.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely, lookAfter, type Outcome } from '../modules/sure-request.ts'
import { createHold } from '../ui/hold.ts'
import { isSameValue } from './over-record.ts'

// A record that is changed in a window, and what comes of it (decision 0023, NK-3 §4). It knows no React and no field.
// The window has what was typed; here is the record it is typed over, and the request. As with a deletion the request
// does not go through the queue of the table, which is told at once what came of it: it is one step, to be undone.

export interface ChangeSeen {
  readonly stage:
    /** What the person has typed into the row before may still be on its way: it is read after that. */
    | 'reading'
    | 'unread'
    | 'open'
    | 'sent'
    /** Saved as far as it may be, and some of it waits for a yes: what became of which is to be read (`told`). */
    | 'told'
    /** It is deleted, or closed to them: what they typed stays to be read, and nothing is saved any more. */
    | 'gone'
  /** As it was read last: what they change is changed in this. */
  readonly record: ReadRecord | null
  /** As they had it before somebody else has changed it; null: nobody has. */
  readonly was: ReadRecord | null
  /** Why it cannot be saved now, by what they typed into the row before; null: it can. */
  readonly held: 'saving' | 'unsaved' | null
  /** The button stands under something else than before: no press is taken yet. */
  readonly isHeld: boolean
  /** No answer came to what was sent last: it may be saved, or still be. */
  readonly isUnsettled: boolean
  /** What people call it, as far as this person is told; empty: it has no number, or that is not known. */
  readonly name: string
  /** The rights or the definition have changed since it was opened. */
  readonly isRenewed: boolean
  /** What became of what was saved from it so far. */
  readonly told: Told
  /** What waits for a yes in the record, by the path of its field. */
  readonly waits: ReadonlyMap<string, readonly Waits[]>
}

export type Saved =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: ErrorCode; readonly fields?: readonly RecordFieldError[] }

/** What the window makes of a record: the cells that are to have another value. */
export type ChangesIn = (record: ReadRecord) => readonly WindowChange[]

/** What became of what they typed (decision 0034 §7). */
export interface Told {
  readonly written: readonly SpotValue[]
  /** Sent to be approved. */
  readonly asked: readonly SpotValue[]
  /** The same waited there already, their own or a colleague's. */
  readonly waited: readonly SpotValue[]
  /** What stood there was typed again: what waited is taken back. */
  readonly withdrawn: readonly SpotValue[]
}

export interface ChangeRun {
  readonly subscribe: (listener: () => void) => () => void
  readonly seen: () => ChangeSeen
  /** Of every press on "Save": whether it is taken. */
  readonly take: () => boolean
  readonly readAgain: () => void
  /**
   * The table was read anew with other rights, or another definition: so is the record. `isLocked`: nothing is typed
   * into the window any more, and of what was read before nothing is said, not even the number.
   */
  readonly renew: (isLocked: boolean) => void
  /** Never without a press. Where no answer came to the one before, that one is asked for again first. */
  readonly save: (changes: ChangesIn) => Promise<Saved>
  /**
   * Whether something is typed that is not saved: whoever leaves the page is told that it was not. `changes`: what the
   * window has now, to be told from what was sent; null: some of it cannot be read, and so was never sent.
   */
  readonly typed: (isTyped: boolean, changes: ChangesIn | null) => void
  /** They leave it. Not while it is on its way, nor before they have read what became of it. */
  readonly close: () => void
  /** They have read that. */
  readonly finish: () => void
  /** The page is taken away. What is on its way is told to the queue at once, and whatever comes of it as well. */
  readonly leave: () => void
}

export interface ChangeOptions {
  readonly send: (
    asked: Pick<RecordChange, 'requestId' | 'version' | 'changes'>,
  ) => Promise<ApiResult<WroteRecord>>
  /** All of the record that this person sees. */
  readonly read: () => Promise<ApiResult<ReadRecord>>
  readonly store: WriteStore
  /** The table as it is by now. */
  readonly view: () => WriteView
  readonly record: string
  /** What people call it; empty: it has no number. */
  readonly name: string
  readonly newId?: () => string
  /** As in DeletionOptions. */
  readonly onSession: (whose: 'other' | 'nobody') => Promise<void>
  /** The window goes. `older`: the rows on screen are not as the server has them, or nobody knows. */
  readonly onEnd: (rows: 'same' | 'older') => void
}

/** What was sent, and is sent again as it was. */
interface Request {
  readonly requestId: string
  /** The record it was typed over. */
  readonly over: ReadRecord
  readonly changes: readonly WindowChange[]
  /** Of the queue, before it was sent first. */
  readonly turn: number
}

const SAVED: Saved = { ok: true }
const NOTHING_TOLD: Told = { written: [], asked: [], waited: [], withdrawn: [] }

export function createChangeRun(options: ChangeOptions): ChangeRun {
  const { store, view, record, send, read, onSession, onEnd } = options
  const { newId = () => crypto.randomUUID() } = options
  const listeners = new Set<() => void>()
  /** Of the queue, when the window was opened: after the rights have changed its record is not named any more. */
  let openedAt = store.turn()
  const heldNow = (): ChangeSeen['held'] => store.seen().heldFrom(record)
  const waitsNow = (): ChangeSeen['waits'] => store.seen().waitsIn(record)
  let seen: ChangeSeen = {
    ...{ stage: 'reading', record: null, was: null, held: heldNow() },
    ...{ isHeld: false, isUnsettled: false, name: options.name, isRenewed: false },
    ...{ told: NOTHING_TOLD, waits: waitsNow() },
  }
  const named = (): { readonly name?: string } => (seen.name === '' ? {} : { name: seen.name })
  /** To be read anew once what is on its way is answered. */
  let isStale = false
  /** Without an answer so far. */
  let lost: Request | null = null
  let inFlight: Request | null = null
  let isTyped = false
  /** Undefined: the window has not said so yet. */
  let changesNow: ChangesIn | null | undefined
  let isOver = false
  /** Nobody looks at it any more. */
  let isLeft = false
  /** Asked anew after an answer: they may have left while it was on its way. */
  const hasLeft = (): boolean => isLeft
  let rows: 'same' | 'older' = 'same'
  let reading = 0
  let isReadingAnew = false
  /** They press "Save": what was asked for before may have that in it already, or be older than its answer. */
  const readLater = (): void => {
    reading += 1
    isStale ||= isReadingAnew
    isReadingAnew = false
  }

  const change = (next: Partial<ChangeSeen>): void => {
    seen = { ...seen, ...next }
    for (const listener of [...listeners]) listener()
  }
  const hold = createHold(() => {
    change({ isHeld: false })
  })
  /** There is something to be read over the button now: a press that was meant for the one before is not taken. */
  const turnTo = (next: Partial<ChangeSeen>): void => {
    hold.begin()
    change({ ...next, isHeld: true })
  }
  const end = (): void => {
    if (isOver) return
    isOver = true
    unlisten()
    hold.stop()
    onEnd(rows)
  }
  const tell = ({ turn, requestId }: Request, became: Became): void => {
    store.changed({ ...{ view: view(), record, request: requestId, became }, ...named() }, turn)
  }
  /** Nobody knows what became of it. What was typed after it was never sent, and that is known. */
  const tellUnsure = (request: Request): void => {
    const hasMore =
      changesNow === null ||
      (changesNow !== undefined && !isSameChange(changesNow(request.over), request.changes))
    tell(request, { is: 'unsure', ...(hasMore ? { hasMore } : {}) })
  }
  /** Somebody else has written into it: `now`, over what the person has seen first. */
  const moveTo = (now: ReadRecord, before = seen.record): void => {
    turnTo({ stage: 'open', record: now, was: seen.was ?? before, held: heldNow() })
  }
  /** `asked`: a request that was refused for that. */
  const goneNow = (asked?: Request): void => {
    const request = asked === undefined ? {} : { request: asked.requestId }
    store.foundDeleted(record, { view: view().id, ...request, ...named() })
    rows = 'older'
    change({ stage: 'gone' })
  }

  /** `isAnew`: with other rights than before: what they see of it may be other than it was, and its number too. */
  async function look(isAnew = false): Promise<void> {
    reading += 1
    const mine = reading
    isReadingAnew = isAnew
    const isWanted = (): boolean => !isOver && mine === reading
    const asked = store.turn()
    const result = await askPatiently(read, isWanted)
    if (!isWanted()) return
    isReadingAnew = false
    if (result?.ok === true) {
      const { record: before } = seen
      if (isAnew) {
        openedAt = asked
        change({ name: result.data.key ?? '' })
        // What was sent without an answer may have made the difference: that is asked first (`save`).
        if (before !== null && result.data.version === before.version)
          change({ record: result.data })
        else if (seen.isUnsettled) return
      }
      if (before === null) change({ stage: 'open', record: result.data, held: heldNow() })
      else if (result.data.version !== before.version) moveTo(result.data)
      return
    }
    const code = result?.error.code
    if (code === 'not_found') goneNow()
    else if (code === 'not_authenticated') {
      end()
      await onSession('nobody')
    } else if (seen.record === null) turnTo({ stage: 'unread' })
  }

  const unlisten = store.subscribe(() => {
    const waits = waitsNow()
    if (!isSameWaits(waits, seen.waits)) change({ waits })
    const held = heldNow()
    if (held === seen.held || isStill(seen.stage)) return
    change({ held })
    // What was typed into the row is saved now, or was left: the record is as it is after that.
    if (held === null || (held === 'unsaved' && seen.record === null)) void look()
  })
  if (seen.held !== 'saving') void look()

  function renew(isLocked: boolean): void {
    // What they read by now is what they have typed themselves.
    if (isOver || isLeft || seen.stage === 'told') return
    change({ isRenewed: true, ...(isLocked ? { name: '' } : {}) })
    const { stage, record: now, held } = seen
    if (stage === 'sent') isStale = true
    // What is asked for later is asked with the rights of then.
    const isLater = stage === 'unread' || (now === null && held === 'saving')
    if (stage === 'gone' || stage === 'sent' || isLater) return
    void look(true)
  }

  /** Nothing was done, and why. */
  function stays(code: ErrorCode, mine: Request, fields?: readonly RecordFieldError[]): Saved {
    if (isLeft) {
      tell(mine, { is: 'not_changed' })
      end()
    } else change({ stage: 'open' })
    return { ok: false, code, ...(fields === undefined ? {} : { fields }) }
  }
  function unknown(mine: Request): Saved {
    lost = mine
    if (isLeft) {
      tellUnsure(mine)
      end()
    } else change({ stage: 'open', isUnsettled: true })
    return { ok: false, code: 'network_error' }
  }
  async function ofSession(
    { whose, mayBeDone }: Extract<Outcome<WroteRecord>, { readonly is: 'session' }>,
    mine: Request,
  ): Promise<Saved> {
    rows = 'older'
    const refused = (): Saved => (mayBeDone ? unknown(mine) : stays('person_changed', mine))
    if (isLeft) return refused()
    if (whose === 'nobody') {
      // The page to sign in comes in place of all this.
      if (mayBeDone) tellUnsure(mine)
      else tell(mine, { is: 'not_changed' })
      end()
      await onSession(whose)
      return { ok: false, code: 'not_authenticated' }
    }
    await onSession(whose)
    // The page is still theirs: what they typed is there, and they are told that nothing was done.
    return refused()
  }
  async function refused(
    { code, recordRefusal: more = {} }: Extract<Outcome<WroteRecord>, { is: 'refused' }>['error'],
    mine: Request,
  ): Promise<Saved> {
    lost = null
    rows = 'older'
    if (seen.isUnsettled) change({ isUnsettled: false })
    if (code === 'record_deleted' || code === 'not_found') {
      goneNow(mine)
      if (isLeft) end()
      return { ok: false, code: 'record_deleted' }
    }
    if (code !== 'version_conflict' || isLeft) return stays(code, mine, more.fields)
    // Without what stands there now they could only press again over the same.
    const there = more.now === undefined ? await lookAfter(read) : null
    const now = more.now ?? (there?.ok === true ? there.data : undefined)
    if (now === undefined || hasLeft()) return stays(code, mine)
    moveTo(now)
    return { ok: false, code }
  }

  /** What was sent, by what the answer says of it. */
  const partsOf = (
    { changes, over }: Request,
    { operationId, proposed = [], record: now }: WroteRecord,
  ): Told => {
    const isNew = new Map(proposed.map((one) => [one.path, one.isNew]))
    /** An answer that was lost says of what waited already nothing when it comes again. */
    const waitsUnsaid = ({ spot, value }: SpotValue): boolean => {
      if (now === null || isNew.has(pathOf(spot)) || isSameValue(valueAt(now.values, spot), value))
        return false
      const waiting = seen.waits.get(pathOf(spot)) ?? []
      return now.version <= over.version + 1 || waiting.some((one) => isSameValue(one.value, value))
    }
    const isBack = ({ spot, value }: SpotValue): boolean =>
      !isNew.has(pathOf(spot)) && isSameValue(valueAt(over.values, spot), value)
    const as = (is: boolean): readonly SpotValue[] =>
      changes.filter(({ spot }) => isNew.get(pathOf(spot)) === is)
    const unsaid = changes.filter((one) => !isBack(one) && waitsUnsaid(one))
    const rest = changes.filter(
      (one) => !isNew.has(pathOf(one.spot)) && !isBack(one) && !unsaid.includes(one),
    )
    // Without an operation the rest of it stood there already.
    return {
      written: operationId === null ? [] : rest,
      asked: as(true),
      waited: [...as(false), ...unsaid],
      withdrawn: changes.filter(isBack),
    }
  }
  const cellsOf = ({ changes, over }: Request): readonly StepCell[] =>
    changes.map(({ spot, value }) => ({
      ...{ spot, value: plainOf(value), bases: [plainOf(valueAt(over.values, spot))] },
    }))
  /** It is saved: the record is as they made it, and perhaps somebody else has been there since. */
  function wrote(answer: WroteRecord, mine: Request): void {
    const { operationId: operation, record: now, warnings, proposed = [], withdrawn = [] } = answer
    const isAsked = proposed.length + withdrawn.length > 0
    const parts = partsOf(mine, answer)
    const { version } = mine.over
    tell(mine, {
      is: 'written',
      operation,
      row: now,
      over: version,
      cells: cellsOf(mine),
      warnings,
      ...(isAsked ? { asked: { proposed, withdrawn, changes: mine.changes } } : {}),
    })
    lost = null
    const { told } = seen
    // Of a field that was sent twice the last word holds.
    const sent = new Set(mine.changes.map(({ spot }) => spotKey(spot)))
    const both = (part: keyof Told): readonly SpotValue[] => [
      ...told[part].filter(({ spot }) => !sent.has(spotKey(spot))),
      ...parts[part],
    ]
    change({
      told: {
        ...{ written: both('written'), asked: both('asked') },
        ...{ waited: both('waited'), withdrawn: both('withdrawn') },
      },
    })
    if (now === null) return
    const own = {
      ...mine.over,
      values: withCells(mine.over, isAsked ? parts.written : mine.changes),
    }
    // Nothing was written: the next version is somebody else's.
    const isAlone = now.version <= version + (isAsked && operation === null ? 0 : 1)
    change({ isUnsettled: false, record: now, was: isAlone ? null : own })
  }

  /** The same request until something is known of it. */
  async function ask(mine: Request, wasLost: boolean): Promise<Outcome<WroteRecord>> {
    const { requestId, over, changes } = mine
    const asked = { requestId, version: over.version, changes: changesOf(changes) }
    const sent = (isLost: boolean): Promise<Outcome<WroteRecord>> =>
      askSurely(() => send(asked), isLost)
    inFlight = mine
    // The page was left while the one before was on its way.
    if (isLeft) tell(mine, { is: 'under_way' })
    const outcome = await sent(wasLost)
    if (outcome.is !== 'unknown') return outcome
    // The record itself says more. As it was, the request may still come late; otherwise it can do nothing any more, and
    // its answer says whose doing it is.
    const there = await lookAfter(read)
    const isMoved = there?.ok === true && there.data.version !== over.version
    const isGone = there?.ok === false && there.error.code === 'not_found'
    const said = isMoved || isGone ? await sent(true) : outcome
    if (isGone && said.is === 'unknown') {
      goneNow()
      lost = mine
      change({ isUnsettled: true })
    }
    return said
  }
  async function settle(mine: Request, wasLost: boolean): Promise<Saved> {
    const outcome = await ask(mine, wasLost)
    inFlight = null
    switch (outcome.is) {
      case 'done':
        wrote(outcome.data, mine)
        return SAVED
      case 'refused':
        return refused(outcome.error, mine)
      case 'session':
        return ofSession(outcome, mine)
      case 'unknown':
        // It is gone, and what became of the request will never be known.
        if (seen.stage === 'gone') {
          if (isLeft) close()
          return { ok: false, code: 'record_deleted' }
        }
        return unknown(mine)
    }
  }

  async function save(changes: ChangesIn): Promise<Saved> {
    const saved = await saveNow(changes)
    if (isStale && !isOver) {
      isStale = false
      renew(false)
    }
    return saved
  }
  /** What waits for a yes stands in no record: the window would send it once more. */
  const unasked = (changes: readonly WindowChange[]): readonly WindowChange[] => {
    const { asked, waited } = seen.told
    const waits = [...asked, ...waited]
    const done = [...waits, ...seen.told.withdrawn]
    return changes.filter((one) => !done.some((other) => isSameChange([one], [other])))
  }
  /** That some of it was not written is to be read before the window goes. */
  function done(): Saved {
    const { asked, waited } = seen.told
    if (isLeft || asked.length + waited.length === 0) end()
    else turnTo({ stage: 'told' })
    return SAVED
  }
  async function saveNow(changes: ChangesIn): Promise<Saved> {
    const { stage, record: over } = seen
    if (isOver || stage !== 'open' || over === null || heldNow() !== null)
      return { ok: false, code: 'service_busy' }
    readLater()
    change({ stage: 'sent' })
    const before = lost
    if (before !== null) {
      const settled = await settle(before, true)
      if (!settled.ok) return settled
      // What they have typed since is still to be saved: over what is there now, if nobody else has been there.
      const { record: now, was } = seen
      const isLeftOver = now !== null && was !== null && unasked(changes(now)).length > 0
      if (isLeftOver) {
        // Of another request than the one that was done: that one stays the last thing they did.
        if (isLeft) return stays('version_conflict', { ...before, requestId: newId() })
        turnTo({ stage: 'open' })
        return { ok: false, code: 'version_conflict' }
      }
    }
    const { record: base } = seen
    const left = base === null ? [] : unasked(changes(base))
    if (base === null || left.length === 0) return done()
    const mine = { requestId: newId(), over: base, changes: left, turn: store.turn() }
    const settled = await settle(mine, false)
    return settled.ok ? done() : settled
  }

  function close(): void {
    if (isOver || seen.stage === 'sent' || seen.stage === 'told') return
    if (lost !== null) {
      tellUnsure(lost)
      rows = 'older'
    }
    end()
  }
  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seen: () => seen,
    take: hold.take,
    readAgain: () => {
      if (isOver || seen.stage !== 'unread' || !hold.take()) return
      turnTo({ stage: 'reading' })
      void look()
    },
    renew,
    save,
    typed: (now, changes) => {
      isTyped = now
      changesNow = changes
    },
    close,
    finish: end,
    leave: () => {
      if (isOver || isLeft) return
      if (seen.stage === 'told') {
        end()
        return
      }
      if (seen.stage === 'sent') {
        isLeft = true
        // Whoever comes back before the answer finds it as the last thing they did.
        if (inFlight !== null) tell(inFlight, { is: 'under_way' })
        return
      }
      if (lost === null && isTyped && seen.stage !== 'gone')
        store.changed(
          { ...{ view: view(), record, became: { is: 'not_changed' } }, ...named() },
          openedAt,
        )
      close()
    },
  }
}

const isSameChange = (one: readonly SpotValue[], other: readonly SpotValue[]): boolean =>
  one.length === other.length &&
  one.every(({ spot, value }) =>
    other.some((its) => spotKey(its.spot) === spotKey(spot) && isSameValue(its.value, value)),
  )

const isSameWaits = (one: ChangeSeen['waits'], other: ChangeSeen['waits']): boolean =>
  JSON.stringify([...one]) === JSON.stringify([...other])
/** What was typed into the row before says nothing to it any more. */
const isStill = (stage: ChangeSeen['stage']): boolean =>
  stage === 'sent' || stage === 'gone' || stage === 'told'

/** Of a link as an answer has it; what it is called nobody asks here. */
const asStored = ({ link, slot }: SpotValue['spot'], value: SpotValue['value']): unknown =>
  link === true ? { items: idsOf(value).map((id) => ({ id, slot })), hasHidden: false } : value
/** The record as this person has made it. */
function withCells(over: ReadRecord, changes: readonly SpotValue[]): ReadRecord['values'] {
  return changes.reduce<ReadRecord['values']>(
    (values, { spot, value }) => ({ ...withValueAt(values, spot, asStored(spot, value)) }),
    over.values,
  )
}
