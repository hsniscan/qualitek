/** The numbers and the keys of records, and which keys are taken (decision 0019 §2 "Otomatik numara", §3). */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { foldKey } from '../model/fold.ts'
import { buildKey } from '../model/key.ts'
import type { BuiltKey } from '../model/key.ts'
import { countedIn, writeNumber } from '../model/number-pattern.ts'
import type { NumberPattern, RecordModel } from '../model/types.ts'
import { coveredBy } from './facts.ts'
import type { Counters } from './locks.ts'
import { ownValue } from './settled-row.ts'
import type { SettledRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

interface NumberedField {
  readonly field: string
  readonly pattern: NumberPattern
  readonly counter: string
}

export const numberedFields = ({ id, plain }: RecordModel): readonly NumberedField[] =>
  [...plain].flatMap(([field, def]) =>
    def.type === 'closed' && def.numbered !== null
      ? [{ field, pattern: def.numbered, counter: `${id}.${field}` }]
      : [],
  )

export type Numbers = ReadonlyMap<string, Readonly<Record<string, string>>>

/** The number an upload has brought for the record; null: the program gives one. */
function broughtBy({ write }: SettledRow, field: string): string | null {
  const own = ownValue(write.data, field)
  return typeof own === 'string' ? own : null
}

/**
 * A number for every record that has none yet, in the order of the request, and what the counters say afterwards. What
 * an upload has brought is counted first, and a counter never goes back: it stands behind every number that is written,
 * or no record of the type could be opened any more.
 */
export function giveNumbers(
  rows: readonly SettledRow[],
  counters: Counters,
): { readonly numbers: Numbers; readonly next: Counters } {
  const next = new Map(counters)
  const lockedAt = (counter: string): number => {
    const n = next.get(counter)
    if (n === undefined) throw new Error('records: a counter that is not locked')
    return n
  }
  for (const row of rows)
    for (const { field, pattern, counter } of numberedFields(row.model)) {
      const n = countedIn(pattern, broughtBy(row, field) ?? '')
      if (n !== null) next.set(counter, Math.max(lockedAt(counter), n + 1))
    }
  const give = ({ field, pattern, counter }: NumberedField): readonly [string, string] => {
    const n = lockedAt(counter)
    next.set(counter, n + 1)
    return [field, writeNumber(pattern, n)]
  }
  const numbers = new Map(
    rows.map((row) => {
      const without = numberedFields(row.model).filter(
        ({ field }) => broughtBy(row, field) === null,
      )
      return [row.id, Object.fromEntries(without.map(give))]
    }),
  )
  return { numbers, next }
}

/** What the key of a record is made of when the write is done. */
export interface KeyedRow {
  readonly id: string
  readonly model: RecordModel
  readonly value: (field: string) => JsonValue | null
  /** The record a link of the key points to; null: there is none. */
  readonly target: (field: string) => string | null
}

export type BuiltKeys = ReadonlyMap<string, BuiltKey>

export interface KeysKnown {
  readonly models: RecordWriter['models']
  /** Party -> its key. */
  readonly parties: ReadonlyMap<string, string>
  /** The key a record has in the database: of one that is not among the rows it is the key. */
  readonly keyOf: (id: string) => string | null
}

/** The key of one record, when those it goes through have theirs. A link to a record that is not written gives none. */
export function keyFor(
  { id, model, value, target }: KeyedRow,
  built: BuiltKeys,
  { parties, keyOf }: Omit<KeysKnown, 'models'>,
): BuiltKey {
  if (model.key.length === 0) return { key: id }
  return buildKey(model, {
    value: (field) => value(field) ?? undefined,
    partyKey: (partyId) => {
      const key = parties.get(partyId)
      if (key === undefined) throw new Error('records: a party that was not read')
      return key
    },
    targetKey: (field) => {
      const to = target(field)
      const own = to === null ? undefined : built.get(to)
      if (own !== undefined && 'key' in own) return own.key
      return to === null ? null : keyOf(to)
    },
  })
}

/** One name for a key as it is compared: in its type, and folded as the database does it (fold.ts). */
export const matchOf = (type: string, key: string): string => `${type} ${foldKey(key)}`

export interface Holder {
  readonly id: string
  readonly isSeen: boolean
}

export interface TypedKey {
  readonly type: string
  readonly key: string
}

/** The records of the project that have one of the keys, by `matchOf`. */
export async function keyHolders(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: readonly TypedKey[],
): Promise<ReadonlyMap<string, Holder>> {
  if (asked.length === 0) return new Map()
  const seen = coveredBy(writer, (type) => writer.access.record(type, 'read'), 'r')
  const [types, keys] = [asked.map(({ type }) => type), asked.map(({ key }) => foldKey(key))]
  // folded here and not in the statement: row level security keeps a function of ours out of the index. Two lists and
  // no join: joined, all records of a project the database takes for a small one are compared with all keys
  const { rows } = await sql<Holder & { type: string; key_match: string }>`
    select r.id, r.type, r.key_match, coalesce(${seen}, false) as "isSeen" from record r
     where r.type = any (${[...new Set(types)]}::text[]) and r.key_match = any (${[...new Set(keys)]}::text[])
       and ${both(inProject('r', writer.at), isLive('r'))}`.execute(tx)
  const wanted = new Set(asked.map(({ type, key }) => matchOf(type, key)))
  const found = rows.filter(({ type, key_match }) => wanted.has(`${type} ${key_match}`))
  return new Map(
    found.map(({ type, key_match, id, isSeen }) => [`${type} ${key_match}`, { id, isSeen }]),
  )
}
