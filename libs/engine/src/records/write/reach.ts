/**
 * Which records a write has to lock (decision 0019 §4, steps 3 and 4). What hangs on a record that gets another key is
 * looked for before the locks, and once more under them: when there is more by then, the write begins again.
 */
import { RestartScope } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { baseOf } from '../model/ground.ts'
import { rowId } from '../model/ids.ts'
import type { RecordModel } from '../model/types.ts'
import { checkValue, sameValue } from '../model/values.ts'
import { dependentIds, readBeside, readKeyed } from './chain.ts'
import type { TypedId } from './chain.ts'
import type { LocksAsked, Strength } from './locks.ts'
import { ownValue } from './settled-row.ts'
import type { ChangedRow, RequestRow } from './settled-row.ts'
import { endedWith } from './standing.ts'
import type { RecordWriter } from './writer.ts'

type Lock = LocksAsked['records'][number]

/** What a request says of the key of a record that is there. */
export interface KeyMove extends TypedId {
  /** It gets another key, or may: the records its key goes through may be renamed as well. */
  readonly isRenamed: boolean
  /** It is put on another record: those that point to it have to say the same (agree.ts). */
  readonly isMoved: boolean
}

interface KeyNow {
  readonly data: JsonObject
  readonly links: readonly { readonly field: string; readonly target: string }[]
}

/** Of a value that is wrong nothing is said: the record is refused for it. */
function changesPart(model: RecordModel, name: string, raw: unknown, now: KeyNow): boolean {
  const field = model.fields.get(name)
  if (field === undefined || field.type === 'closed') return false
  if (field.type === 'link') {
    const target = isObject(raw) ? rowId(raw['id']) : null
    const there = now.links.find((link) => link.field === name)?.target ?? null
    return (raw === null || target !== null) && target !== there
  }
  if (field.type === 'table' || field.type === 'group') return false
  const there = ownValue(now.data, name) ?? undefined
  const checked = checkValue(field, raw, there)
  return 'value' in checked && !sameValue(checked.value ?? undefined, there)
}

const namedKeyFields = (model: RecordModel, changes: unknown): readonly string[] =>
  isObject(changes)
    ? model.key.map(({ field }) => field).filter((field) => Object.hasOwn(changes, field))
    : []

export const namesKey = (model: RecordModel, { changes }: ChangedRow): boolean =>
  namedKeyFields(model, changes).length > 0

export function keyMove(model: RecordModel, { id, changes }: ChangedRow, now: KeyNow): KeyMove {
  const raw = isObject(changes) ? changes : {}
  const changed = namedKeyFields(model, changes).filter((name) =>
    changesPart(model, name, raw[name], now),
  )
  const base = baseOf(model)
  return {
    ...{ id, type: model.id },
    isRenamed: changed.length > 0,
    isMoved: base !== null && changed.includes(base.field),
  }
}

/** Every id the request writes into a link: some are nobody's, and those lock nothing. */
export function namedTargets(model: RecordModel, changes: unknown): readonly string[] {
  if (!isObject(changes)) return []
  const ids = new Set<string>()
  const walk = (value: unknown, depth: number): void => {
    if (Array.isArray(value)) {
      if (depth > 0) for (const one of value as readonly unknown[]) walk(one, depth - 1)
      return
    }
    if (!isObject(value)) return
    const id = rowId(value['id'])
    if (id !== null) ids.add(id)
    if (depth > 0) for (const inner of Object.values(value)) walk(inner, depth - 1)
  }
  for (const [name, value] of Object.entries(changes))
    // { set: [{ id }] } is as deep as it gets
    if (model.fields.get(name)?.type === 'link') walk(value, 2)
  return [...ids]
}

/** What the write holds, once the locks are there. */
export class Held {
  readonly #locks: ReadonlyMap<string, ReadonlySet<Strength>>

  constructor(locks: readonly Lock[]) {
    const byId = Map.groupBy(locks, ([id]) => id)
    this.#locks = new Map(
      [...byId].map(([id, all]) => [id, new Set(all.map(([, strength]) => strength))]),
    )
  }

  /** Throws RestartScope when one of the records is not held as strongly: it came after the look at them. */
  need(ids: Iterable<string>, ...enough: readonly Strength[]): void {
    for (const id of ids) {
      const held = this.#locks.get(id)
      if (held === undefined || !enough.some((strength) => held.has(strength)))
        throw new RestartScope('grown')
    }
  }
}

export interface Moves {
  readonly renamed: readonly TypedId[]
  readonly moved: readonly TypedId[]
}

export const movesOf = (all: readonly KeyMove[]): Moves => ({
  renamed: all.filter(({ isRenamed }) => isRenamed),
  moved: all.filter(({ isMoved }) => isMoved),
})

/** The locks of everything the request names and of what hangs on it. Asked without a lock, so it may be too little. */
export async function foresee(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly RequestRow[],
): Promise<readonly Lock[]> {
  const modelOf = ({ type }: RequestRow): RecordModel | undefined => writer.models.types.get(type)
  const changed = rows.flatMap((row) => {
    const model = modelOf(row)
    return row.op === 'update' && model !== undefined ? [{ row, model }] : []
  })
  const naming = changed.filter(({ row, model }) => namesKey(model, row))
  const now = new Map(
    (
      await readKeyed(
        tx,
        writer,
        naming.map(({ row }) => row.id),
      )
    ).map((one) => [one.id, one]),
  )
  const { renamed, moved } = movesOf(
    naming.flatMap(({ row, model }) => {
      const there = now.get(row.id)
      return there === undefined ? [] : [keyMove(model, row, there)]
    }),
  )
  // too many are not locked: the write is refused for them (rekey.ts)
  const chain = (await dependentIds(tx, writer, renamed)) ?? []
  const beside = (await readBeside(tx, writer, moved)) ?? []
  const back = rows.filter(({ op }) => op === 'restore').map(({ id }) => id)
  const ended = await endedWith(tx, writer, back)
  const lock = (ids: readonly string[], strength: Strength): readonly Lock[] =>
    ids.map((id) => [id, strength])
  const targets = [
    ...changed.flatMap(({ row, model }) => namedTargets(model, row.changes)),
    ...[...ended.values()].flatMap((links) => links.map(({ target }) => target)),
  ]
  return [
    ...lock(
      rows.filter(({ op }) => op === 'delete' || op === 'restore').map(({ id }) => id),
      'update',
    ),
    ...lock([...renamed.map(({ id }) => id), ...chain], 'update'),
    ...lock([...changed.map(({ row }) => row.id), ...beside.map(({ id }) => id)], 'no key update'),
    ...lock(targets, 'key share'),
  ]
}
