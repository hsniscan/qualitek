/**
 * The records that point to one that cannot be deleted because of them (decision 0019 §1, `record_linked`): a few of
 * those the person sees, and whether there is one they do not. A link in a field that is closed to them counts as not
 * seen: that it is there would say what the field holds.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { coversRow } from '../../access/row-filter.ts'
import { both, inProject, isLive, NEVER } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import type { Label } from '../../access/column-names.ts'
import { LIMITS } from '../model/limits.ts'
import type { RecordReader } from './load.ts'
import { readRecords } from './read-records.ts'

export interface Linker {
  readonly type: string
  /** What such a record is called: only of a type whose record the person is told of. */
  readonly label: Label
  readonly id: string
  readonly key: string | null
}
export interface LinkedBy {
  readonly records: readonly Linker[]
  readonly hasHidden: boolean
}

/** Whether the person sees the record `r` and the field of its link `l`, as far as the type says. */
function isTold({ access, at }: RecordReader): Condition {
  const cases = [...access.compiled.types].flatMap(([type, { fields }]) => {
    const read = access.record(type, 'read')
    if (read === null) return []
    const seen = [...fields.keys()].filter((name) => read.permits.some((p) => p.visible.has(name)))
    return [sql`when ${type} then l.field = any (${seen}::text[]) and ${coversRow(read, 'r', at)}`]
  })
  return cases.length === 0
    ? NEVER
    : sql<boolean>`coalesce(case r.type ${sql.join(cases, sql` `)} end, false)`
}

export async function readLinkedBy(
  tx: ScopedDb,
  reader: RecordReader,
  id: string,
): Promise<LinkedBy> {
  const { access, at } = reader
  const live = both(inProject('l', at), isLive('l'), isLive('r'))
  const { rows } = await sql<{ id: string; type: string; field: string }>`
    select r.id, r.type, min(l.field) as field from record_link l join record r on r.id = l.from_id
     where l.to_id = ${id}::uuid and ${live} and ${isTold(reader)}
     group by r.id order by r.type, r.key, r.id limit ${LIMITS.linkedBy}`.execute(tx)
  const others = await sql<{ is_there: boolean }>`
    select exists (select 1 from record_link l join record r on r.id = l.from_id
                    where l.to_id = ${id}::uuid and ${live} and not ${isTold(reader)}) as is_there`.execute(
    tx,
  )
  const told = new Map<string, Linker>()
  const labelOf = (type: string): Label => access.compiled.types.get(type)?.label ?? {}
  for (const [type, some] of Map.groupBy(rows, (row) => row.type)) {
    const read = access.record(type, 'read')
    if (read === null) continue
    const fields = [...new Set(some.map(({ field }) => field))]
    const fieldOf = new Map(some.map((row) => [row.id, row.field]))
    const ids = some.map((row) => row.id)
    for (const { id: from, key, values } of await readRecords(tx, reader, read, ids, fields))
      // the field may be closed on this record only
      if (Object.hasOwn(values, fieldOf.get(from) ?? ''))
        told.set(from, { type, label: labelOf(type), id: from, key })
  }
  const records = rows.flatMap((row) => told.get(row.id) ?? [])
  return { records, hasHidden: others.rows[0]?.is_there === true || records.length < rows.length }
}
