import type { ApiResult } from '../../api/contract.ts'
import type {
  FieldOptions,
  OptionsAsked,
  ReadRecord,
  ResolveAsked,
  ResolvedCells,
  RecordChange,
  Reversal,
  RevertedOperation,
  WroteRecord,
} from '../../api/records-client.ts'
import type { CellSpot } from './cell-spot.ts'
import type { LookedUp } from './lookup.ts'
import { failure, PERSON, rig, settled, storeOn, type Rig } from './test-writes.ts'
import type { WriteView } from './write-state.ts'
import type { WriteStore } from './write-store.ts'
import type { SeenRow } from './writes-seen.ts'

// Things with a drawing, a part of that drawing, two makers in their places, tags and an owner: made up. Every
// request waits until the test answers it, and then the server does what the real one does.

export const NAMED = {
  drawing: { field: 'drawing', link: true, key: true },
  part: { field: 'part', link: true, key: true, within: ['drawing'] },
  first: { field: 'makers', link: true, slot: 0 },
  second: { field: 'makers', link: true, slot: 1 },
  tags: { field: 'tags', link: true, many: true },
  owner: { field: 'owner', shares: true },
  note: { field: 'note' },
} as const satisfies Record<string, CellSpot>
export type NamedSpot = keyof typeof NAMED
const PATHS: Readonly<Record<NamedSpot, string>> = {
  ...{ drawing: 'drawing', part: 'part', first: 'makers[0]', second: 'makers[1]' },
  ...{ tags: 'tags', owner: 'owner', note: 'note' },
}
export const NAMED_VIEW: WriteView = {
  ...{ id: 'things', type: 'thing', columns: Object.values(PATHS) },
  spots: Object.values(NAMED),
}

export interface One {
  readonly id: string
  readonly name: string
  /** Of a part: its drawing. */
  readonly on?: string
  readonly shares?: true
}
const one = (id: string, name: string, more: Partial<One> = {}): One => ({ id, name, ...more })
/** Both drawings have a P-01; two makers are called K-9. */
export const DIRECTORY = {
  drawing: [one('d1', 'DR-1'), one('d2', 'DR-2'), one('d3', 'DR-3')],
  part: [
    ...[one('p11', 'P-01', { on: 'd1' }), one('p12', 'P-02', { on: 'd1' })],
    ...[one('p21', 'P-01', { on: 'd2' }), one('p23', 'P-03', { on: 'd2' })],
    one('p31', 'P-01', { on: 'd3' }),
  ],
  makers: [one('m14', 'K-014'), one('m15', 'K-015'), one('m9a', 'K-9'), one('m9b', 'K-9')],
  tags: [one('t1', 'T1'), one('t2', 'T2'), one('t3', 'T3')],
  owner: [one('o1', 'Firma A'), one('o2', 'Ana Firma', { shares: true }), one('o3', 'Firma B')],
} as const
type Listed = keyof typeof DIRECTORY
const isListed = (field: string): field is Listed => Object.hasOwn(DIRECTORY, field)
const nameOf = (field: Listed, id: string): string =>
  (DIRECTORY[field] as readonly One[]).find((other) => other.id === id)?.name ?? id

export interface Things {
  readonly drawing?: string | null
  readonly part?: string | null
  readonly makers?: readonly (string | null)[]
  readonly tags?: readonly string[]
  readonly owner?: string | null
  readonly note?: string | null
}
interface Stored {
  readonly version: number
  readonly fields: Things
}

const EMPTY: Required<Things> = {
  ...{ drawing: null, part: null, makers: [null, null], tags: [], owner: null, note: null },
}
const linkOf = (field: Listed, id: string, slot?: number): object => ({
  ...{ link: `${field}>${id}`, id, key: nameOf(field, id), label: nameOf(field, id) },
  ...(slot === undefined ? {} : { slot }),
})

export function rowOfThings(id: string, { version, fields }: Stored): SeenRow {
  const { drawing, part, makers, tags, owner, note } = { ...EMPTY, ...fields }
  const links = (items: readonly object[]): object => ({ items, hasHidden: false })
  const values = {
    drawing: links(drawing === null ? [] : [linkOf('drawing', drawing)]),
    part: links(part === null ? [] : [linkOf('part', part)]),
    makers: links(makers.flatMap((to, slot) => (to === null ? [] : [linkOf('makers', to, slot)]))),
    tags: links(tags.map((to) => linkOf('tags', to))),
    owner: owner === null ? null : { id: owner, name: nameOf('owner', owner) },
    note,
  }
  return { id, version, key: id, closed: [], values }
}

function optionsOf({ field, ...asked }: OptionsAsked): FieldOptions['options'] {
  const name = field.split('[')[0] ?? ''
  const all: readonly One[] = isListed(name) ? DIRECTORY[name] : []
  return all
    .filter(({ id }) => !('ids' in asked) || asked.ids.includes(id))
    .map(({ id, name: label, shares }) => ({ id, label, ...(shares === true ? { shares } : {}) }))
}

type Id = { readonly id: string } | null
interface Changes {
  readonly drawing?: Id
  readonly part?: Id
  readonly makers?: {
    readonly set: readonly { readonly slot: number; readonly id: string | null }[]
  }
  readonly tags?: {
    readonly add: readonly { readonly id: string }[]
    readonly remove: readonly string[]
  }
  readonly owner?: string | null
  readonly note?: string | null
}
function applied(fields: Things, { drawing, part, makers, tags, ...plain }: Changes): Things {
  const before = { ...EMPTY, ...fields }
  const places = before.makers.map((to, slot) => {
    const set = makers?.set.find((other) => other.slot === slot)
    return set === undefined ? to : set.id
  })
  const gone = new Set(tags?.remove ?? [])
  return {
    ...{ ...before, ...plain, makers: places },
    ...(drawing === undefined ? {} : { drawing: drawing?.id ?? null }),
    ...(part === undefined ? {} : { part: part?.id ?? null }),
    tags: [
      ...before.tags.filter((id) => !gone.has(`tags>${id}`)),
      ...(tags?.add ?? []).map(({ id }) => id),
    ],
  }
}

export interface Call<Asked, Answer> {
  readonly asked: Asked
  readonly answer: (result?: ApiResult<Answer>) => Promise<void>
  /** The server does it, and nobody is told. */
  readonly reach: () => void
}
export interface NamedRig extends Rig {
  readonly store: WriteStore
  readonly records: Map<string, Stored>
  readonly commits: readonly {
    readonly record: string
    readonly changes: object
    readonly fields: Things
  }[]
  readonly writes: readonly Call<RecordChange & { readonly id: string }, WroteRecord>[]
  readonly undos: readonly Call<Reversal & { readonly operation: string }, RevertedOperation>[]
  readonly names: readonly Call<ResolveAsked, ResolvedCells>[]
  readonly kinds: readonly Call<OptionsAsked, FieldOptions>[]
  readonly session: { person: string }
  /** Types a name; `ids`: one for each part, null: only the server knows. */
  readonly name: (
    record: string,
    spot: NamedSpot,
    text: string,
    ids?: readonly (string | null)[],
  ) => void
  /** Takes one of the list, found with a part of its name. */
  readonly choose: (record: string, spot: NamedSpot, typed: string, id: string) => void
  readonly value: (record: string, spot: NamedSpot, value: string | null) => void
  /** There is such a record from now on, whoever has opened it. */
  readonly there: (field: 'drawing' | 'part', one: One) => void
  readonly added: Map<string, readonly One[]>
  /** Another person changes it. */
  readonly byOther: (record: string, fields: Things) => void
  readonly refresh: () => void
  readonly state: (record: string, spot: NamedSpot) => string | undefined
  /** Answers all there is, until nothing is asked any more. */
  readonly answerAll: () => Promise<void>
  /** The page is loaded again. */
  readonly again: () => Promise<NamedRig>
}

/** What the server has answered to each request: also when the page that sent it was loaded again. */
const DONE = new WeakMap<NamedRig['records'], Map<string, ApiResult<WroteRecord>>>()

export async function namedRig(
  fields: Things = {},
  before?: Pick<
    NamedRig,
    'records' | 'commits' | 'storage' | 'locks' | 'clock' | 'session' | 'added'
  >,
): Promise<NamedRig> {
  const records = before?.records ?? new Map<string, Stored>()
  if (before === undefined) {
    for (const id of ['r1', 'r2', 'r3']) records.set(id, { version: 1, fields })
  }
  const commits = (before?.commits ?? []) as { record: string; changes: object; fields: Things }[]
  const session = before?.session ?? { person: PERSON }
  const added = before?.added ?? new Map<string, readonly One[]>()
  const allOf = (field: Listed): readonly One[] => [
    ...(DIRECTORY[field] as readonly One[]),
    ...(added.get(field) ?? []),
  ]
  const done = DONE.get(records) ?? new Map<string, ApiResult<WroteRecord>>()
  DONE.set(records, done)
  const pending = new Set<unknown>()
  const held = <Asked, Answer>(
    calls: Call<Asked, Answer>[],
    asked: Asked,
    work: () => ApiResult<Answer>,
    told: (result: ApiResult<Answer>) => void = () => undefined,
  ): Promise<ApiResult<Answer>> =>
    new Promise((resolve) => {
      const call: Call<Asked, Answer> = {
        asked,
        reach: () => {
          work()
        },
        answer: async (result) => {
          if (pending.has(call)) {
            if (result !== undefined) told(result)
            resolve(result ?? work())
          }
          pending.delete(call)
          await settled()
        },
      }
      pending.add(call)
      calls.push(call)
    })
  const writes: Call<RecordChange & { readonly id: string }, WroteRecord>[] = []
  const undos: Call<Reversal & { readonly operation: string }, RevertedOperation>[] = []
  const operations = new Map<string, { id: string; before: Things; after: Things }>()
  const names: Call<ResolveAsked, ResolvedCells>[] = []
  const kinds: Call<OptionsAsked, FieldOptions>[] = []

  const write = (id: string, asked: RecordChange): ApiResult<WroteRecord> => {
    if (asked.person !== session.person) return failure('person_changed')
    const said = done.get(asked.requestId)
    if (said !== undefined) return said
    const stored = records.get(id)
    if (stored === undefined) return failure('not_found')
    if (stored.version !== asked.version)
      return failure('version_conflict', {
        recordRefusal: { now: rowOfThings(id, stored) as ReadRecord },
      })
    const next = applied(stored.fields, asked.changes)
    const ground = allOf('part').find((other) => other.id === next.part)?.on
    if (ground !== undefined && next.drawing !== null && ground !== next.drawing)
      return failure('validation_failed', {
        recordRefusal: {
          fields: ['part', 'drawing'].map((path) => ({ path, code: 'link_mismatch' })),
        },
      })
    const now = { version: stored.version + 1, fields: next }
    records.set(id, now)
    operations.set(asked.requestId, { id, before: { ...EMPTY, ...stored.fields }, after: next })
    commits.push({ record: id, changes: asked.changes, fields: next })
    const answer = {
      ok: true,
      data: { operationId: asked.requestId, record: rowOfThings(id, now), warnings: [] },
    } as unknown as ApiResult<WroteRecord>
    done.set(asked.requestId, answer)
    return answer
  }
  /** Each field that still has the value it was given goes back. */
  const undone = (operation: string, requestId: string): ApiResult<RevertedOperation> => {
    const one = operations.get(operation)
    const stored = one === undefined ? undefined : records.get(one.id)
    if (one === undefined || stored === undefined) return failure('not_found')
    const { id, before, after } = one
    const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
    const names_ = Object.keys(after) as (keyof Things)[]
    const changed = names_.filter((name) => !isSame(before[name], after[name]))
    const now = { ...EMPTY, ...stored.fields }
    const going = changed.filter((name) => isSame(now[name], after[name]))
    const old = Object.fromEntries(going.map((name) => [name, before[name]]))
    const next = { version: stored.version + 1, fields: { ...now, ...old } }
    if (going.length > 0) {
      records.set(id, next)
      operations.set(requestId, { id, before: now, after: next.fields })
    }
    const fields = changed.filter((name) => !going.includes(name)).map((path) => ({ path }))
    return {
      ok: true,
      data: {
        operationId: going.length === 0 ? null : requestId,
        reverted: going.length === 0 ? 0 : 1,
        skipped:
          fields.length === 0
            ? []
            : [{ type: 'thing', id, key: null, code: 'changed', whole: false, fields }],
        record: rowOfThings(id, going.length === 0 ? stored : next) as ReadRecord,
      },
    }
  }
  const resolved = ({ field, person, resolve }: ResolveAsked): ApiResult<ResolvedCells> => {
    if (person !== session.person) return failure('person_changed')
    const name = field.split('[')[0] ?? ''
    const all: readonly One[] = isListed(name) ? allOf(name) : []
    const answers = resolve.map(({ text, with: row = {} }): ResolvedCells['resolved'][number] => {
      const short = text.split('/').at(-1) ?? ''
      const ground = text.includes('/') ? text.split('/')[0] : undefined
      const ofGround = allOf('drawing').find((other) => other.name === ground)?.id
      const found = all.filter(
        (other) =>
          other.name.toLowerCase() === short.toLowerCase() &&
          (other.on === undefined || other.on === (ofGround ?? row['drawing'])),
      )
      if (found.length > 1) return { many: true }
      const [only] = found
      if (only === undefined) return { missing: true }
      const isElsewhere = only.on !== undefined && only.on !== row['drawing']
      return isElsewhere ? { elsewhere: true } : { id: only.id }
    })
    return { ok: true, data: { resolved: answers, stamp: 's' } }
  }
  const all = rig({
    ...(before === undefined
      ? {}
      : { storage: before.storage, locks: before.locks, clock: before.clock }),
    client: {
      createRecord: () => Promise.reject(new Error('not here')),
      updateRecord: (_project, _type, id, asked) =>
        held(
          writes,
          { ...asked, id },
          () => write(id, asked),
          // Refused once it is refused each time: another try of the same request may still be on its way.
          (result) => {
            if (!result.ok && result.error.code === 'validation_failed')
              done.set(asked.requestId, result)
          },
        ),
      revertOperation: (_project, operation, asked) =>
        held(undos, { ...asked, operation }, () => undone(operation, asked.requestId)),
      resolve: (_project, _type, asked) => held(names, asked, () => resolved(asked)),
      options: (_project, _type, asked) =>
        held(kinds, asked, () => ({
          ok: true,
          data: { options: optionsOf(asked), hasMore: false, stamp: 's' },
        })),
    },
  })
  const store = storeOn(all)
  await settled()
  const at = (record: string, spot: NamedSpot): Parameters<WriteStore['open']>[0] => {
    const stored = records.get(record)
    const row = stored === undefined ? undefined : rowOfThings(record, stored)
    const shown = row === undefined ? undefined : store.seen().rowOf(row, NAMED_VIEW.id)
    return {
      ...{ record, view: NAMED_VIEW, spot: NAMED[spot] },
      ...(shown === undefined ? {} : { row: shown }),
    }
  }
  const things: NamedRig = {
    ...{ ...all, store, records, commits, writes, undos, names, kinds, session, added },
    there: (field, one) => {
      added.set(field, [...(added.get(field) ?? []), one])
    },
    name: (record, spot, text, ids = []) => {
      const parts = spot === 'tags' ? text.split('; ') : [text]
      store.lookUp(at(record, spot), {
        text,
        look: {
          path: PATHS[spot],
          of: (spot === 'owner' ? 'party' : 'link') satisfies LookedUp,
          parts: parts.map((part, n) => {
            const id = ids[n]
            return id == null ? { text: part } : { text: part, id }
          }),
        },
      })
    },
    choose: (record, spot, text, id) => {
      const field = NAMED[spot].field
      store.lookUp(at(record, spot), {
        ...{ text, shown: isListed(field) ? nameOf(field, id) : '?' },
        look: { path: PATHS[spot], of: 'link', parts: [{ text, id }], isChosen: true },
      })
    },
    value: (record, spot, value) => {
      store.write(at(record, spot), { text: value ?? '', value })
    },
    byOther: (record, more) => {
      const stored = records.get(record)
      if (stored === undefined) return
      records.set(record, { version: stored.version + 1, fields: { ...stored.fields, ...more } })
    },
    refresh: () => {
      const rows = [...records].map(([id, stored]) => rowOfThings(id, stored))
      store.saw(NAMED_VIEW, rows, store.turn())
    },
    state: (record, spot) => store.seen().cellAt(record, NAMED[spot])?.state,
    answerAll: async () => {
      for (let round = 0; round < 50 && pending.size > 0; round += 1) {
        for (const call of [...writes, ...undos, ...names, ...kinds])
          if (pending.has(call)) await call.answer()
      }
    },
    again: async () => {
      store.flush()
      all.locks.releaseAll()
      return namedRig(fields, { ...things })
    },
  }
  return things
}
