/**
 * What the rules of a record need of the database (decision 0030 §3, §4): the rows of their tables, and who wrote a
 * value. Read in the transaction that writes, without a look at the rights of the person: what a rule gives does not
 * hang on who writes the record. So nothing that stands in a row goes into an answer. Only its id does, with the number
 * of records that have a value of it (`used`, standing-fills.ts), and that only to whoever sees the whole table and
 * every field its rules read (access/fill-rights.ts).
 */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { writeChange } from '../model/change-path.ts'
import type { ChangePlace } from '../model/change-path.ts'
import { NO_PAST } from '../model/fill-history.ts'
import type { Past, PastChange } from '../model/fill-history.ts'
import { inKeyOrder } from '../model/fills.ts'
import type { RuleRow } from '../model/fills.ts'
import type { CompiledRecords } from '../model/types.ts'
import type { RecordWriter } from './writer.ts'

/** A row as it stood when it was read. */
export interface ReadRuleRow extends RuleRow {
  readonly version: number
}

/** Table -> its rows that are not deleted, in the order of their keys. */
export type RuleRows = ReadonlyMap<string, readonly ReadRuleRow[]>

export async function readRuleRows(
  tx: ScopedDb,
  { at, models }: Pick<RecordWriter, 'at'> & { readonly models: Pick<CompiledRecords, 'types'> },
  tables: Iterable<string>,
): Promise<RuleRows> {
  const types = [...new Set(tables)]
  if (types.length === 0) return new Map()
  const { rows } = await sql<Omit<ReadRuleRow, 'key'> & { readonly key: string }>`
    select r.id, r.type, r.key, r.version, r.data from record r
     where r.type = any (${types}::text[]) and ${both(inProject('r', at), isLive('r'))}`.execute(tx)
  const hasKey = (type: string): boolean => (models.types.get(type)?.key.length ?? 0) > 0
  const all = rows.map((row) => ({ ...row, key: hasKey(row.type) ? row.key : null }))
  const byTable = Map.groupBy(all, ({ type }) => type)
  return new Map(types.map((type) => [type, inKeyOrder(byTable.get(type) ?? [])]))
}

export interface PlaceOf {
  readonly record: string
  readonly place: ChangePlace
}

/** A place of a record as its history names it. */
export function placeName({ record, place }: PlaceOf): string {
  const { path, item, linkId } = writeChange(place)
  return [record, path, item ?? '', linkId ?? ''].join(' ')
}

const inOrder = <T extends { readonly seq: string }>(row: T): Omit<T, 'seq'> & { seq: number } => ({
  ...row,
  seq: Number(row.seq),
})

/** The history of these places, whole. Two statements, however many there are. */
export async function readPasts(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  places: readonly PlaceOf[],
): Promise<(place: PlaceOf) => Past> {
  if (places.length === 0) return () => NO_PAST
  const ids = [...new Set(places.map(({ record }) => record))]
  const paths = [...new Set(places.map(({ place }) => writeChange(place).path))]
  type Row = Omit<PastChange, 'seq'> & {
    readonly name: string
    readonly seq: string
  }
  const { rows } = await sql<Row>`
    select concat_ws(' ', c.record_id::text, c.path, coalesce(c.item, ''), coalesce(c.link_id::text, '')) as name,
           c.operation_id as operation, c.old_value as old, c.new_value as now, c.by_engine as "byEngine",
           c.seq::text as seq
      from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)} and c.path = any (${paths}::text[])
     order by c.seq`.execute(tx)
  const operations = [...new Set(rows.map(({ operation }) => operation))]
  const { rows: undoing } = await sql<{ id: string; undone: string }>`
    select o.id, o.reverts_operation_id as undone from operation o
     where o.id = any (${operations}::uuid[]) and ${inProject('o', at)}
       and o.reverts_operation_id is not null`.execute(tx)
  const reverts = new Map(undoing.map(({ id, undone }) => [id, undone]))
  const byPlace = Map.groupBy(rows.map(inOrder), ({ name }) => name)
  return (place) => ({ changes: byPlace.get(placeName(place)) ?? [], reverts })
}

/**
 * What the operation left in places it did not write itself, where somebody has written since: the old value of the
 * first change after it. `since`: record -> the last change of the operation there.
 */
export async function readLeft(
  tx: ScopedDb,
  { at }: RecordWriter,
  {
    since,
    paths,
  }: { readonly since: ReadonlyMap<string, number>; readonly paths: readonly string[] },
): Promise<(place: PlaceOf) => JsonValue | null | undefined> {
  if (since.size === 0 || paths.length === 0) return () => undefined
  const { rows } = await sql<{ record: string; name: string; old: JsonValue | null; seq: string }>`
    select c.record_id as record,
           concat_ws(' ', c.record_id::text, c.path, coalesce(c.item, ''), coalesce(c.link_id::text, '')) as name,
           c.old_value as old, c.seq::text as seq
      from record_change c
     where c.record_id = any (${[...since.keys()]}::uuid[]) and ${inProject('c', at)}
       and c.path = any (${paths}::text[]) and c.seq > ${Math.min(...since.values())}::int8
     order by c.seq`.execute(tx)
  const left = new Map<string, JsonValue | null>()
  for (const { record, name, old, seq } of rows)
    if (Number(seq) > (since.get(record) ?? Infinity) && !left.has(name)) left.set(name, old)
  // as a rule nobody has written since, and it is asked for every place of ten thousand records
  return left.size === 0 ? () => undefined : (place) => left.get(placeName(place))
}
