import { isDeepStrictEqual } from 'node:util'
import type { ApiError, ApiResult } from '../../api/contract.ts'
import type {
  ReadRecord,
  RecordChange,
  RecordsClient,
  WroteRecord,
} from '../../api/records-client.ts'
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

type Fields = Readonly<Partial<Record<SpotName, string | null>>>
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
  const values = { ...told(['no', 'day', 'size']), sides }
  return { id, version, key: fields.no ?? null, closed: [], values }
}

/** The fields a request writes, by the names of the tests. */
function fieldsIn(changes: object): Fields {
  const { sides, ...plain } = changes as { readonly sides?: { readonly one?: Fields } } & Fields
  return { ...plain, ...sides?.one }
}

export interface Commit {
  readonly record: string
  readonly spot: SpotName
  readonly value: string | null
  readonly before: string | null
  readonly by: string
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
  readonly byOther: (id: string, fields: Fields) => void
  /** What the rules make of a write: other fields of the record, written with it (decision 0030). */
  readonly rules: { fill: ((written: Fields) => Fields) | null }
  readonly remove: (id: string) => void
  readonly update: RecordsClient['updateRecord']
  readonly create: RecordsClient['createRecord']
} {
  const records = new Map<string, Stored>()
  const commits: Commit[] = []
  const done = new Map<string, string>()
  const bodies = new Map<string, unknown>()
  const session: Server['session'] = { person: PERSON, refusal: null }
  const closed = new Set<SpotName>()
  const rules: Server['rules'] = { fill: null }

  const now = (id: string, columns: readonly string[] = VIEW.columns): ReadRecord | null => {
    const one = records.get(id)
    if (one === undefined || one.isDeleted === true) return null
    const open = columns.filter((column) => !closed.has(column.split('.').at(-1) as SpotName))
    return rowOfFields(id, one.version, one.fields, { columns: open }) as ReadRecord
  }
  const commit = (id: string, version: number, fields: Fields, by: string): void => {
    const before = records.get(id)?.fields ?? {}
    // what the person says themselves no rule writes over
    const filled = { ...rules.fill?.(fields), ...fields }
    for (const [name, value] of Object.entries(filled)) {
      const spot = name as SpotName
      const byRule = !Object.hasOwn(fields, name)
      if (byRule && (before[spot] ?? null) === value) continue
      const who = byRule ? ruleOf(by) : by
      commits.push({ record: id, spot, value, before: before[spot] ?? null, by: who })
    }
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
    if (before !== undefined && !isDeepStrictEqual(before, { id, ...body }))
      throw new Error('a request was sent again with another body')
    bodies.set(requestId, { id, ...body })
    if (session.refusal !== null) return failure(session.refusal)
    if (body.person !== session.person) return failure('person_changed')
    if (!done.has(requestId)) return undefined
    const { data } = answer(id, requestId, body.columns) as { readonly data: WroteRecord }
    return { ok: true, data: { ...data, replayed: true } }
  }
  const refusal = (fields: Fields): ApiResult<never> | undefined => {
    const hidden = Object.keys(fields).find((name) => closed.has(name as SpotName))
    if (hidden !== undefined) {
      const wrong = { fields: [{ path: hidden, code: 'unknown_field' }] }
      return failure('unknown_field', { recordRefusal: wrong })
    }
    const bad = Object.entries(fields).find(([, value]) => value?.startsWith('bad') === true)
    if (bad === undefined) return undefined
    const wrong = { fields: [{ path: bad[0], code: 'pattern' }] }
    return failure('validation_failed', { recordRefusal: wrong })
  }

  return {
    ...{ records, commits, bodies, session, closed, rules },
    rows: ({ columns } = VIEW) =>
      [...records.keys()].map((id) => now(id, columns)).filter((one) => one !== null),
    byOther: (id, fields) => {
      const one = records.get(id)
      if (one !== undefined && one.isDeleted !== true)
        commit(id, one.version + 1, fields, 'somebody else')
    },
    remove: (id) => {
      const one = records.get(id)
      if (one !== undefined) records.set(id, { ...one, isDeleted: true })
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
      const refused = refusal(fields)
      if (refused !== undefined) return Promise.resolve(refused)
      const entries = Object.entries(fields) as readonly [SpotName, string | null][]
      if (entries.every(([name, value]) => (one.fields[name] ?? null) === value))
        return Promise.resolve(answer(id, null, asked.columns))
      commit(id, one.version + 1, fields, PERSON)
      done.set(asked.requestId, id)
      return Promise.resolve(answer(id, asked.requestId, asked.columns))
    },
    create: (_project, _type, asked) => {
      const before = known(asked.id, asked)
      if (before !== undefined) return Promise.resolve(before)
      if (records.has(asked.id)) return Promise.resolve(failure('id_taken'))
      const fields = fieldsIn(asked.values)
      const refused = refusal(fields)
      if (refused !== undefined) return Promise.resolve(refused)
      commit(asked.id, 1, fields, PERSON)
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
export const NAMELESS: Pick<WriteClient, 'resolve' | 'options'> = {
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
    client: { updateRecord: server.update, createRecord: server.create },
    ...parts,
  }
}
type AnyRig = Omit<Rig, 'storage'> & Pick<TabParts, 'storage'>
export const storeOn = ({ client, clock, storage, locks }: AnyRig, person = PERSON): WriteStore =>
  createWriteStore({
    ...{ clock, person, newId, project: PROJECT, client: { ...NAMELESS, ...client } },
    keeper: createKeeper({ storage, locks, newId }, person, PROJECT),
  })
