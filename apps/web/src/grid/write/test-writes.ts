import { isDeepStrictEqual } from 'node:util'
import { isRenamed } from '@qualitek/engine/records'
import type { ApiError, ApiResult } from '../../api/contract.ts'
import type {
  ReadRecord,
  RecordChange,
  RecordsClient,
  RevertedOperation,
  WroteRecord,
} from '../../api/records-client.ts'
import type { Label } from '../types.ts'
import type { CellSpot } from './cell-spot.ts'
import { createKeeper, type TabLocks, type TabParts } from './keeper.ts'
import type { WriteView } from './write-state.ts'
import { createWriteStore, type Clock, type WriteClient, type WriteStore } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// A server, a clock and a tab for the tests of the queue: made up, and as unreliable as is asked for.

export const PERSON = 'person-1'
export const PROJECT = 'project-1'

export const SPOTS = {
  no: { field: 'no', key: true },
  day: { field: 'day' },
  size: { field: 'size' },
  heat: { field: 'sides.heat', item: 'one' },
  material: { field: 'sides.material', item: 'one' },
} as const satisfies Record<string, CellSpot>
export type SpotName = keyof typeof SPOTS
export const SPOT_NAMES = Object.keys(SPOTS) as readonly SpotName[]

export const VIEW: WriteView = {
  ...{ id: 'log', type: 'thing', columns: ['no', 'day', 'size', 'one.heat', 'one.material'] },
  spots: Object.values(SPOTS),
}

/** Another table with the same records: it has other columns. */
export const OTHER_VIEW: WriteView = {
  ...{ id: 'other', type: 'thing', columns: ['no', 'size', 'one.heat'] },
  spots: [SPOTS.no, SPOTS.size, SPOTS.heat],
}

/** Two places of a link, for the tests that ask for them: somebody may give them other names (decision 0031, K87). */
export const PLACES = {
  first: { field: 'makers', link: true, slot: 0 },
  second: { field: 'makers', link: true, slot: 1 },
} as const satisfies Record<string, CellSpot>
export type PlaceName = keyof typeof PLACES
export const PLACE_NAMES = Object.keys(PLACES) as readonly PlaceName[]
export const isPlace = (spot: string): spot is PlaceName => Object.hasOwn(PLACES, spot)
export type AnySpot = SpotName | PlaceName
export type PlaceLabels = Readonly<Record<PlaceName, Label>>
const withPlaces = (view: WriteView): WriteView => ({
  ...view,
  columns: [...view.columns, 'makers[0]', 'makers[1]'],
  spots: [...view.spots, ...Object.values(PLACES)],
})
export const PLACED_VIEW = withPlaces(VIEW)
export const PLACED_OTHER_VIEW = withPlaces(OTHER_VIEW)

type Fields = Readonly<Partial<Record<AnySpot, string | null>>>
interface Stored {
  readonly version: number
  readonly fields: Fields
  readonly isDeleted?: true
}

/** As the server sends it: an empty field is null, one that the table does not have is not there. */
export const rowOfFields = (
  id: string,
  version: number,
  fields: Fields,
  { columns }: Pick<WriteView, 'columns'> = VIEW,
): SeenRow => {
  const told = (names: readonly SpotName[], before = ''): Fields =>
    Object.fromEntries(
      names
        .filter((name) => columns.includes(before + name))
        .map((name) => [name, fields[name] ?? null]),
    )
  const sides = { one: told(['heat', 'material'], 'one.') }
  const items = PLACE_NAMES.flatMap((name) => {
    const [{ slot }, linked = null] = [PLACES[name], fields[name]]
    return linked === null ? [] : [{ link: `${linked}@${String(slot)}`, id: linked, slot }]
  })
  const makers = columns.includes('makers[0]') ? { makers: { items, hiddenSlots: [] } } : {}
  const values = { ...told(['no', 'day', 'size']), sides, ...makers }
  return { id, version, key: fields.no ?? null, closed: [], values }
}

/** The fields a request writes, by the names of the tests. */
export function fieldsIn(changes: object): Fields {
  const { sides, makers, ...plain } = changes as {
    readonly sides?: { readonly one?: Fields }
    readonly makers?: { readonly set: readonly SetPlace[] }
  } & Fields
  const linked = (makers?.set ?? []).map(({ slot, id }) => [placeAt(slot), id] as const)
  return { ...plain, ...sides?.one, ...Object.fromEntries(linked) }
}
interface SetPlace {
  readonly slot: number
  readonly id: string | null
  readonly name?: Label
}
const placeAt = (slot: number): PlaceName => (slot === 0 ? 'first' : 'second')
/** The places a request writes, in its order. */
export const placesIn = (changes: object): readonly SetPlace[] =>
  (changes as { readonly makers?: { readonly set: readonly SetPlace[] } }).makers?.set ?? []

/**
 * What stays the same when a request is sent again: not what a place is called, for they may have agreed to its new name
 * since.
 */
function withoutNames(body: object): object {
  const same = ([key, value]: readonly [string, unknown]): readonly [string, unknown] => {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, 'makers'))
      return [key, value]
    const set = placesIn(value).map(({ slot, id }) => ({ slot, id }))
    return [key, { ...value, makers: { set } }]
  }
  return Object.fromEntries(Object.entries(body).map(same))
}

/** Who has written what an undoing brought back. */
export const UNDONE = 'an undoing'
const pathOf = (spot: AnySpot): { readonly path: string; readonly item?: string } => {
  const { field, item }: CellSpot = isPlace(spot) ? PLACES[spot] : SPOTS[spot]
  return { path: field, ...(item === undefined ? {} : { item }) }
}

export interface Commit {
  readonly record: string
  readonly spot: AnySpot
  readonly value: string | null
  readonly before: string | null
  readonly by: string
  /** Of a place: what it was called when this was written. */
  readonly called?: Label
}

/** Who a value a rule has written is told to be from: whoever wrote what the rule looks up by. */
export const ruleOf = (by: string): string => `a rule, for ${by}`

export const failure = (
  code: ApiError['code'],
  more: Partial<ApiError> = {},
): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null, ...more },
})

/** Keeps records as the real one does: versions, and the same answer to the same request. */
export function createServer(): {
  readonly records: Map<string, Stored>
  readonly commits: Commit[]
  readonly bodies: Map<string, unknown>
  readonly rows: (view?: Pick<WriteView, 'columns'>) => readonly SeenRow[]
  /** `refusal`: what this person is answered to everything, before anything else is looked at. */
  readonly session: { person: string; refusal: ApiError['code'] | null }
  /** Fields that are closed to this person. */
  readonly closed: Set<SpotName>
  /** What the places are called at this moment, whatever a table has read; null: nobody compares it. */
  readonly places: { called: PlaceLabels | null }
  readonly byOther: (id: string, fields: Fields) => void
  /**
   * What the rules make of a write: other fields of the record, written with it (decision 0030). Whether a value is a
   * rule's is not read from it: a person may have typed the same.
   */
  readonly rules: {
    fill: ((written: Fields, before: Fields, ruled: ReadonlySet<AnySpot>) => Fields) | null
    /**
     * What they say today, where an undoing would bring `old` back; left out: the same. `isRule`: a rule had written
     * that, and nobody has typed it.
     */
    again?: (spot: AnySpot, old: string | null, now: Fields, isRule: boolean) => string | null
  }
  /** Whether what stands there was written by a rule. */
  readonly isRuled: (id: string, spot: SpotName) => boolean
  readonly remove: (id: string) => void
  /** Another record is linked to these: whoever opened one does not take it back. */
  readonly linked: Set<string>
  /** Whether this person may delete a record, as the rows say it; null: they say nothing. */
  readonly rights: { canDelete: boolean | null }
  /** Records that were put into the bin and taken out of it, in their order. */
  readonly moves: string[]
  readonly update: RecordsClient['updateRecord']
  readonly create: RecordsClient['createRecord']
  /**
   * Undoes a change of fields, each that still has the value it was given; a rule's with what it was made of. Of an
   * opening the record is deleted, unless somebody else was there since.
   */
  readonly revert: RecordsClient['revertOperation']
  /** What a window asks for. */
  readonly erase: RecordsClient['deleteRecord']
  readonly bringBack: RecordsClient['restoreRecord']
  /** Somebody else does it. */
  readonly backByOther: (id: string) => void
} {
  const records = new Map<string, Stored>()
  const commits: Commit[] = []
  const done = new Map<string, string>()
  const bodies = new Map<string, unknown>()
  interface Operation {
    readonly record: string
    readonly changes: readonly {
      readonly spot: AnySpot
      readonly old: string | null
      readonly now: string | null
      /** A rule has written it, with what it looks up by. */
      readonly isRuled: boolean
      /** What stood there before was a rule's. */
      readonly wasRule: boolean
    }[]
    revertedBy: string | null
    /** Of the record itself: it was opened, deleted or brought back, when there were so many commits. */
    readonly whole?: {
      readonly is: 'there' | 'deleted'
      readonly since: number
      /** Undone only as long as nothing else was done with the record as a whole; null: of its opening. */
      readonly move: number | null
    }
  }
  const operations = new Map<string, Operation>()
  const session: Server['session'] = { person: PERSON, refusal: null }
  const closed = new Set<SpotName>()
  const places: Server['places'] = { called: null }
  const rules: Server['rules'] = { fill: null }
  /** By record: the fields in which a rule has written what stands there. */
  const ruledIn = new Map<string, ReadonlySet<AnySpot>>()
  const linked = new Set<string>()
  const rights: Server['rights'] = { canDelete: null }
  const moves: string[] = []
  const byOthers = new Map<string, number>()

  const now = (id: string, columns: readonly string[] = VIEW.columns): ReadRecord | null => {
    const one = records.get(id)
    if (one === undefined || one.isDeleted === true) return null
    const open = columns.filter((column) => !closed.has(column.split('.').at(-1) as SpotName))
    const row = rowOfFields(id, one.version, one.fields, { columns: open })
    const { canDelete } = rights
    if (canDelete === null) return row as ReadRecord
    return {
      ...row,
      can: { delete: canDelete, assign: false, writable: [] },
    } as unknown as ReadRecord
  }
  const commit = (
    id: string,
    version: number,
    fields: Fields,
    {
      by,
      operation,
      ruled = new Set(),
      back = new Set(),
    }: {
      readonly by: string
      readonly operation?: string
      readonly ruled?: ReadonlySet<string>
      /** Of an undoing: where a rule's own comes back. */
      readonly back?: ReadonlySet<string>
    },
  ): void => {
    const before = records.get(id)?.fields ?? {}
    // What the person says themselves no rule writes over; and what an undoing brings back is as it was.
    const were = ruledIn.get(id) ?? new Set()
    const filled = by === UNDONE ? fields : { ...rules.fill?.(fields, before, were), ...fields }
    if (operation !== undefined) {
      const changes = (Object.entries(filled) as readonly [AnySpot, string | null][])
        .map(([spot, value]) => ({
          ...{ spot, old: before[spot] ?? null, now: value },
          isRuled: ruled.has(spot) || !Object.hasOwn(fields, spot),
          wasRule: were.has(spot),
        }))
        .filter(({ old, now: next }) => old !== next)
      const since = commits.length + Object.keys(filled).length
      const whole = { is: 'there', since, move: null } as const
      operations.set(operation, {
        ...{ record: id, changes, revertedBy: null },
        ...(records.has(id) ? {} : { whole }),
      })
    }
    for (const [name, value] of Object.entries(filled)) {
      const spot = name as AnySpot
      const byRule = !Object.hasOwn(fields, name)
      if (byRule && (before[spot] ?? null) === value) continue
      const who = byRule ? ruleOf(by) : by
      const called = isPlace(spot) ? places.called?.[spot] : undefined
      commits.push({
        ...{ record: id, spot, value, before: before[spot] ?? null, by: who },
        ...(called === undefined ? {} : { called }),
      })
    }
    // The same once more changes nothing, nor whose it is.
    const isRuleNow = (spot: SpotName): boolean => {
      if (!Object.hasOwn(filled, spot) || (before[spot] ?? null) === filled[spot])
        return were.has(spot)
      return by === UNDONE ? back.has(spot) : !Object.hasOwn(fields, spot)
    }
    ruledIn.set(id, new Set(SPOT_NAMES.filter(isRuleNow)))
    records.set(id, { version, fields: { ...before, ...filled } })
  }
  const answer = (
    id: string,
    requestId: string | null,
    columns?: readonly string[],
  ): ApiResult<WroteRecord> => ({
    ok: true,
    data: { operationId: requestId, record: now(id, columns), warnings: [] },
  })
  /** Undefined: it is new, and from this person. */
  const known = (
    id: string,
    { requestId, ...body }: Pick<RecordChange, 'requestId' | 'person' | 'columns'>,
  ): ApiResult<WroteRecord> | undefined => {
    const before = bodies.get(requestId)
    const told = withoutNames({ id, ...body })
    if (before !== undefined && !isDeepStrictEqual(before, told))
      throw new Error('a request was sent again with another body')
    bodies.set(requestId, told)
    if (session.refusal !== null) return failure(session.refusal)
    if (body.person !== session.person) return failure('person_changed')
    if (!done.has(requestId)) return undefined
    const { data } = answer(id, requestId, body.columns) as { readonly data: WroteRecord }
    return { ok: true, data: { ...data, replayed: true } }
  }
  const movesOf = (id: string): number =>
    moves.filter((move) => move.startsWith(`${id} `)).length + (byOthers.get(id) ?? 0)
  /** Into the bin or out of it; the operation can be undone. */
  const move = (id: string, next: 'there' | 'deleted', requestId: string): void => {
    const one = records.get(id)
    if (one === undefined) return
    records.set(id, {
      ...{ fields: one.fields, version: one.version + 1 },
      ...(next === 'deleted' ? { isDeleted: true } : {}),
    })
    moves.push(`${id} ${next}`)
    const whole = { is: next, since: commits.length, move: movesOf(id) }
    operations.set(requestId, { record: id, changes: [], revertedBy: null, whole })
    done.set(requestId, id)
  }
  const refusal = (changes: object): ApiResult<never> | undefined => {
    const [fields, set] = [fieldsIn(changes), placesIn(changes)]
    const hidden = Object.keys(fields).find((name) => closed.has(name as SpotName))
    if (hidden !== undefined) {
      const wrong = { fields: [{ path: hidden, code: 'unknown_field' }] }
      return failure('unknown_field', { recordRefusal: wrong })
    }
    const bad = Object.entries(fields).find(([, value]) => value?.startsWith('bad') === true)
    const wrongPlaces = set.flatMap(({ slot, id, name }, index) => {
      const now = places.called?.[placeAt(slot)]
      const at = { path: 'makers', index }
      if (name !== undefined && now !== undefined && isRenamed(name, now))
        return [{ ...at, code: 'place_renamed' }]
      return id?.startsWith('bad') === true ? [{ ...at, code: 'link_not_found' }] : []
    })
    const isOfPlace = bad !== undefined && isPlace(bad[0])
    if (bad === undefined && wrongPlaces.length === 0) return undefined
    const plain = bad === undefined || isOfPlace ? [] : [{ path: bad[0], code: 'pattern' }]
    return failure('validation_failed', { recordRefusal: { fields: [...plain, ...wrongPlaces] } })
  }

  const revert: Server['revert'] = (_project, operationId, { requestId, person, record }) => {
    const answered = (
      operation: string | null,
      skipped: readonly { readonly code: string; readonly fields: readonly AnySpot[] }[],
      more: object = {},
    ): ApiResult<RevertedOperation> => ({
      ok: true,
      data: {
        ...{ operationId: operation, reverted: operation === null ? 0 : 1 },
        skipped: skipped.map(({ code, fields }) => ({
          ...{ type: 'thing', id: undone?.record ?? '', key: null, code },
          ...{ whole: fields.length === 0, fields: fields.map((spot) => pathOf(spot)) },
        })),
        ...(record === undefined ? {} : { record: now(record.id, record.columns) }),
        ...more,
      },
    })
    const asked = { operationId, person, record }
    const undone = operations.get(operationId)
    const before = bodies.get(requestId)
    if (before !== undefined && !isDeepStrictEqual(before, asked))
      return Promise.resolve(failure('request_taken'))
    bodies.set(requestId, asked)
    if (session.refusal !== null) return Promise.resolve(failure(session.refusal))
    if (person !== session.person) return Promise.resolve(failure('person_changed'))
    if (done.has(requestId)) return Promise.resolve(answered(requestId, [], { replayed: true }))
    if (undone === undefined) return Promise.resolve(failure('not_found'))
    if (undone.revertedBy !== null) return Promise.resolve(failure('already_reverted'))
    const one = records.get(undone.record)
    if (undone.whole !== undefined && one !== undefined) {
      const { is, since, move: at } = undone.whole
      const isLast = at === null || at === movesOf(undone.record)
      const stays = (code: string): Promise<ApiResult<RevertedOperation>> =>
        Promise.resolve(answered(null, [{ code, fields: [] }]))
      if (is === 'deleted') {
        if (rights.canDelete === false) return Promise.resolve(failure('forbidden'))
        if (one.isDeleted !== true || !isLast) return stays('changed')
      } else {
        // Of one that was brought back it looks first whether that was the last thing done with it.
        if (one.isDeleted === true) return stays(isLast ? 'record_deleted' : 'changed')
        const isTheirs = commits
          .slice(since)
          .some(({ record: id, by }) => id === undone.record && by.includes('somebody else'))
        const code = isTheirs || !isLast ? 'changed' : linked.has(undone.record) ? 'linked' : null
        // Whoever may not delete it is not told which of the two it is.
        if (code !== null && rights.canDelete === false)
          return Promise.resolve(failure('forbidden'))
        if (code !== null) return stays(code)
      }
      move(undone.record, is === 'there' ? 'deleted' : 'there', requestId)
      undone.revertedBy = requestId
      return Promise.resolve(answered(requestId, []))
    }
    if (one === undefined || one.isDeleted === true)
      return Promise.resolve(answered(null, [{ code: 'record_deleted', fields: [] }]))
    if (undone.changes.some(({ spot }) => !isPlace(spot) && closed.has(spot)))
      return Promise.resolve(failure('forbidden'))
    const isIntact = ({ spot, now: value }: Operation['changes'][number]): boolean =>
      (one.fields[spot] ?? null) === value
    // What a rule has made goes back with what it was made of, and is nobody's news without that (0030, section 6).
    const isBack = undone.changes.some((change) => !change.isRuled && isIntact(change))
    const going = undone.changes.filter((change) => isIntact(change) && (isBack || !change.isRuled))
    const again = ({ spot, old, isRuled, wasRule }: Operation['changes'][number]): string | null =>
      isRuled ? old : (rules.again?.(spot, old, one.fields, wasRule) ?? old)
    const stays = undone.changes.filter(
      (change) => !isIntact(change) || (going.includes(change) && again(change) !== change.old),
    )
    const skipped =
      stays.length === 0 ? [] : [{ code: 'changed', fields: stays.map(({ spot }) => spot) }]
    if (going.length === 0) return Promise.resolve(answered(null, skipped))
    const fields = Object.fromEntries(going.map((change) => [change.spot, again(change)]))
    const ruled = new Set(going.filter(({ isRuled }) => isRuled).map(({ spot }) => spot))
    const back = new Set(going.filter(({ wasRule }) => wasRule).map(({ spot }) => spot))
    const how = { by: UNDONE, operation: requestId, ruled, back }
    commit(undone.record, one.version + 1, fields, how)
    undone.revertedBy = requestId
    done.set(requestId, undone.record)
    return Promise.resolve(answered(requestId, skipped))
  }

  return {
    ...{ records, commits, bodies, session, closed, places, rules, revert, linked, rights, moves },
    rows: ({ columns } = VIEW) =>
      [...records.keys()].map((id) => now(id, columns)).filter((one) => one !== null),
    byOther: (id, fields) => {
      const one = records.get(id)
      if (one !== undefined && one.isDeleted !== true)
        commit(id, one.version + 1, fields, { by: 'somebody else' })
    },
    isRuled: (id, spot) => ruledIn.get(id)?.has(spot) === true,
    remove: (id) => {
      const one = records.get(id)
      if (one === undefined || one.isDeleted === true) return
      records.set(id, { ...one, version: one.version + 1, isDeleted: true })
      byOthers.set(id, (byOthers.get(id) ?? 0) + 1)
    },
    backByOther: (id) => {
      const one = records.get(id)
      if (one?.isDeleted !== true) return
      records.set(id, { fields: one.fields, version: one.version + 1 })
      byOthers.set(id, (byOthers.get(id) ?? 0) + 1)
    },
    erase: (_project, _type, id, asked) => {
      const before = known(id, asked)
      if (before !== undefined) return Promise.resolve(before)
      const one = records.get(id)
      if (one === undefined) return Promise.resolve(failure('not_found'))
      if (rights.canDelete === false) return Promise.resolve(failure('forbidden'))
      if (one.isDeleted === true) return Promise.resolve(failure('record_deleted'))
      const shown = now(id, asked.columns)
      if (one.version !== asked.version && shown !== null)
        return Promise.resolve(failure('version_conflict', { recordRefusal: { now: shown } }))
      if (linked.has(id)) return Promise.resolve(failure('record_linked'))
      move(id, 'deleted', asked.requestId)
      return Promise.resolve(answer(id, asked.requestId, asked.columns))
    },
    bringBack: (_project, _type, id, asked) => {
      const before = known(id, asked)
      if (before !== undefined) return Promise.resolve(before)
      if (rights.canDelete === false) return Promise.resolve(failure('forbidden'))
      if (records.get(id)?.isDeleted !== true) return Promise.resolve(failure('not_deleted'))
      move(id, 'there', asked.requestId)
      return Promise.resolve(answer(id, asked.requestId, asked.columns))
    },
    update: (_project, _type, id, asked) => {
      const before = known(id, asked)
      if (before !== undefined) return Promise.resolve(before)
      const one = records.get(id)
      if (one === undefined) return Promise.resolve(failure('not_found'))
      if (one.isDeleted === true) return Promise.resolve(failure('record_deleted'))
      const shown = now(id, asked.columns)
      if (one.version !== asked.version && shown !== null)
        return Promise.resolve(failure('version_conflict', { recordRefusal: { now: shown } }))
      const fields = fieldsIn(asked.changes)
      const refused = refusal(asked.changes)
      if (refused !== undefined) return Promise.resolve(refused)
      const entries = Object.entries(fields) as readonly [AnySpot, string | null][]
      if (entries.every(([name, value]) => (one.fields[name] ?? null) === value))
        return Promise.resolve(answer(id, null, asked.columns))
      commit(id, one.version + 1, fields, { by: PERSON, operation: asked.requestId })
      done.set(asked.requestId, id)
      return Promise.resolve(answer(id, asked.requestId, asked.columns))
    },
    create: (_project, _type, asked) => {
      const before = known(asked.id, asked)
      if (before !== undefined) return Promise.resolve(before)
      if (records.has(asked.id)) return Promise.resolve(failure('id_taken'))
      const fields = fieldsIn(asked.values)
      const refused = refusal(asked.values)
      if (refused !== undefined) return Promise.resolve(refused)
      commit(asked.id, 1, fields, { by: PERSON, operation: asked.requestId })
      done.set(asked.requestId, asked.id)
      return Promise.resolve(answer(asked.id, asked.requestId, asked.columns))
    },
  }
}
export type Server = ReturnType<typeof createServer>

/** Everything that was waiting for a promise has gone on. */
export const settled = async (): Promise<void> => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve()
}

export interface TestClock extends Clock {
  readonly pass: (ms: number) => Promise<void>
}
export function createClock(): TestClock {
  let now = Date.UTC(2026, 11, 24, 8)
  let last = 0
  const timers = new Map<number, { readonly at: number; readonly run: () => void }>()
  return {
    now: () => now,
    after: (ms, run) => {
      last += 1
      const id = last
      timers.set(id, { at: now + ms, run })
      return () => {
        timers.delete(id)
      }
    },
    pass: async (ms) => {
      const end = now + ms
      await settled()
      for (;;) {
        const [next] = [...timers]
          .filter(([, { at }]) => at <= end)
          .toSorted(([, a], [, b]) => a.at - b.at)
        if (next === undefined) break
        timers.delete(next[0])
        now = Math.max(now, next[1].at)
        next[1].run()
        await settled()
      }
      now = end
    },
  }
}

export function createStorage(): Storage {
  const items = new Map<string, string>()
  return {
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, text) => {
      items.set(name, text)
    },
    removeItem: (name) => {
      items.delete(name)
    },
    clear: () => {
      items.clear()
    },
    key: (at) => [...items.keys()][at] ?? null,
    get length() {
      return items.size
    },
  }
}

/** The locks of a browser, as far as the queue uses them. */
export function createLocks(): TabLocks & {
  readonly releaseAll: () => void
} {
  const held = new Map<string, Promise<unknown>>()
  const request = async (
    name: string,
    { signal }: { readonly signal: AbortSignal },
    work: () => Promise<void>,
  ): Promise<unknown> => {
    const aborted = new Promise<never>((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(new Error('aborted'))
      })
    })
    aborted.catch(() => undefined)
    while (held.has(name)) await Promise.race([held.get(name), aborted])
    const running = work()
    held.set(name, running)
    await running
    held.delete(name)
    return undefined
  }
  return {
    request,
    /** The page they were of is gone. */
    releaseAll: () => {
      held.clear()
    },
  }
}

/** Of a table without a cell that names a record. */
export const NAMELESS: Pick<
  WriteClient,
  'resolve' | 'options' | 'revertOperation' | 'judgeDoubt' | 'proposals'
> = {
  proposals: {
    withdraw: () => Promise.reject(new Error('nothing waits here')),
    list: () => Promise.reject(new Error('nothing waits here')),
  },
  judgeDoubt: () => Promise.reject(new Error('nothing is doubtful here')),
  revertOperation: () => Promise.reject(new Error('nothing is undone here')),
  resolve: () => Promise.reject(new Error('nobody is named here')),
  options: () => Promise.reject(new Error('nobody is named here')),
}

let ids = 0
export const newId = (): string => {
  ids += 1
  return `id-${String(ids)}`
}

/** One page of a tab. */
export interface Rig {
  readonly server: Server
  readonly clock: TestClock
  readonly storage: Storage
  readonly locks: ReturnType<typeof createLocks>
  readonly client: Pick<WriteClient, 'createRecord' | 'updateRecord'> & Partial<WriteClient>
}
export const rig = (parts: Partial<Rig> = {}): Rig => {
  const server = parts.server ?? createServer()
  return {
    server,
    clock: createClock(),
    storage: createStorage(),
    locks: createLocks(),
    client: {
      updateRecord: server.update,
      createRecord: server.create,
      revertOperation: server.revert,
    },
    ...parts,
  }
}
type AnyRig = Omit<Rig, 'storage'> & Pick<TabParts, 'storage'>
export const storeOn = ({ client, clock, storage, locks }: AnyRig, person = PERSON): WriteStore =>
  createWriteStore({
    ...{ clock, person, newId, project: PROJECT, client: { ...NAMELESS, ...client } },
    keeper: createKeeper({ storage, locks, newId }, person, PROJECT),
  })
