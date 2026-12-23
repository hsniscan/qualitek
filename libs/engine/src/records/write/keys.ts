/** The numbers and the keys of new records, and which keys are taken (decision 0019 §2 "Otomatik numara", §3). */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject, isLive } from '../../access/sql-parts.ts'
import { foldKey } from '../model/fold.ts'
import { buildKey } from '../model/key.ts'
import type { BuiltKey } from '../model/key.ts'
import { targetsOf } from '../model/links.ts'
import { writeNumber } from '../model/number-pattern.ts'
import type { NumberPattern, RecordModel } from '../model/types.ts'
import { coveredBy } from './facts.ts'
import type { Facts } from './facts.ts'
import type { Counters } from './locks.ts'
import { valueOf } from './settled-row.ts'
import type { NewRecord, SettledRow } from './settled-row.ts'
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

/** A number for every record that has one, in the order of the request, and what the counters say afterwards. */
export function giveNumbers(
  rows: readonly SettledRow[],
  counters: Counters,
): { readonly numbers: Numbers; readonly next: Counters } {
  const next = new Map(counters)
  const give = ({ field, pattern, counter }: NumberedField): readonly [string, string] => {
    const n = next.get(counter)
    if (n === undefined) throw new Error('records: a counter that is not locked')
    next.set(counter, n + 1)
    return [field, writeNumber(pattern, n)]
  }
  const numbers = new Map(
    rows.map(({ id, model }) => [id, Object.fromEntries(numberedFields(model).map(give))]),
  )
  return { numbers, next }
}

export type BuiltKeys = ReadonlyMap<string, BuiltKey>

/** The key of each record, those first that others go through. A link to a record that is not written gives none. */
export function buildKeys(
  rows: readonly SettledRow[],
  numbers: Numbers,
  { models, facts }: { readonly models: RecordWriter['models']; readonly facts: Facts },
): BuiltKeys {
  const place = new Map(models.keyOrder.map((type, i) => [type, i]))
  const placeOf = ({ model }: SettledRow): number => place.get(model.id) ?? 0
  const built = new Map<string, BuiltKey>()
  for (const row of [...rows].sort((a, b) => placeOf(a) - placeOf(b))) {
    const { id, model, write } = row
    const source = {
      value: (field: string) => valueOf({ write, numbers: numbers.get(id) ?? {} }, field),
      partyKey: (partyId: string) => {
        const key = facts.parties.get(partyId)
        if (key === undefined) throw new Error('records: a party that was not read')
        return key
      },
      targetKey: (field: string) => {
        const change = write.links.get(field)
        const [target = ''] = change === undefined ? [] : targetsOf(change)
        const own = built.get(target)
        return own !== undefined && 'key' in own
          ? own.key
          : (facts.records.get(target)?.key ?? null)
      },
    }
    built.set(id, model.key.length === 0 ? { key: id } : buildKey(model, source))
  }
  return built
}

/** One name for a key as it is compared: in its type, and folded as the database does it (fold.ts). */
export const matchOf = (type: string, key: string): string => `${type} ${foldKey(key)}`

export interface Holder {
  readonly id: string
  readonly isSeen: boolean
}

/** The records of the project that have one of the keys, by `matchOf`. */
export async function keyHolders(
  tx: ScopedDb,
  writer: RecordWriter,
  rows: readonly Pick<NewRecord, 'model' | 'key'>[],
): Promise<ReadonlyMap<string, Holder>> {
  if (rows.length === 0) return new Map()
  const seen = coveredBy(writer, (type) => writer.access.record(type, 'read'), 'r')
  const [types, keys] = [rows.map(({ model }) => model.id), rows.map(({ key }) => foldKey(key))]
  // folded here and not in the statement: row level security keeps a function of ours out of the index
  const { rows: found } = await sql<Holder & { type: string; key_match: string }>`
    select r.id, r.type, r.key_match, coalesce(${seen}, false) as "isSeen"
      from unnest(${types}::text[], ${keys}::text[]) a (type, key_match)
      join record r on r.type = a.type and r.key_match = a.key_match
       and ${inProject('r', writer.at)} and ${isLive('r')}`.execute(tx)
  return new Map(
    found.map(({ type, key_match, id, isSeen }) => [`${type} ${key_match}`, { id, isSeen }]),
  )
}
