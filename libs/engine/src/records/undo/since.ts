/**
 * What happened after an operation (decision 0019 §6, "Dokunulmamış", "Değişmiş mi"): whether somebody else has worked
 * on a record that would go, who points to it, and which values beside a link are no longer what the operation wrote.
 * One table in each statement, with a list of ids: joined, the database may read all of a project (chain.ts).
 */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { writeChange } from '../model/change-path.ts'
import type { Linkers } from '../write/rules.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Undone } from './changes.ts'
import { membersIn } from './members.ts'
import type { LaterParts } from './plan-parts.ts'

interface Asked {
  readonly operationId: string
  readonly records: readonly Undone[]
}

const idsOf = (records: readonly Undone[]): readonly string[] => records.map(({ id }) => id)

/** Record -> the operation that deleted it or brought it back last, in the order of `seq`: the clock may go back. */
export async function lastMoves(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map()
  const { path } = writeChange({ at: 'deleted' })
  const { rows } = await sql<{ record: string; operation: string }>`
    select c.record_id as record, c.operation_id as operation from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)} and c.path = ${path}
     order by c.seq`.execute(tx)
  return new Map(rows.map(({ record, operation }) => [record, operation]))
}

/** Those of the records that somebody else has changed since, in another operation; an assignment is a change too. */
export async function changedByOthers(
  tx: ScopedDb,
  { at, userId }: RecordWriter,
  { operationId, records }: Asked,
): Promise<ReadonlySet<string>> {
  if (records.length === 0) return new Set()
  const since = new Map(records.map((one) => [one.id, one.since]))
  const { rows } = await sql<{ record: string; operation: string; seq: string }>`
    select c.record_id as record, c.operation_id as operation, max(c.seq)::text as seq from record_change c
     where c.record_id = any (${idsOf(records)}::uuid[]) and ${inProject('c', at)}
       and c.operation_id <> ${operationId}::uuid and c.seq > ${Math.min(...since.values())}::int8
     group by c.record_id, c.operation_id`.execute(tx)
  const later = rows.filter(({ record, seq }) => Number(seq) > (since.get(record) ?? 0))
  if (later.length === 0) return new Set()
  const operations = [...new Set(later.map(({ operation }) => operation))]
  const { rows: others } = await sql<{ id: string }>`
    select o.id from operation o
     where o.id = any (${operations}::uuid[]) and ${inProject('o', at)} and o.actor_id <> ${userId}::uuid`.execute(
    tx,
  )
  const byOthers = new Set(others.map(({ id }) => id))
  return new Set(later.flatMap((row) => (byOthers.has(row.operation) ? [row.record] : [])))
}

/**
 * Those with a step, or a state they were moved to. Of a record that was brought back only what came after that: its
 * earlier steps were there when somebody threw it away.
 */
export async function movedOn(
  tx: ScopedDb,
  { at }: RecordWriter,
  records: readonly Undone[],
): Promise<ReadonlySet<string>> {
  if (records.length === 0) return new Set()
  const ids = idsOf(records)
  const micros = (column: string): RawBuilder<string> =>
    sql<string>`(pg_catalog.date_part('epoch', ${sql.ref(column)}) * 1000000)::int8::text`
  const { rows } = await sql<{ record: string; time: string }>`
    select s.record_id as record, ${micros('s.created_at')} as time from step_instance s
     where s.record_id = any (${ids}::uuid[]) and ${inProject('s', at)}
    union all
    select h.record_id, ${micros('h.created_at')} from state_history h
     where h.record_id = any (${ids}::uuid[]) and ${inProject('h', at)} and h.from_state is not null`.execute(
    tx,
  )
  const byId = new Map(records.map((one) => [one.id, one]))
  return new Set(
    rows.flatMap(({ record, time }) => {
      const one = byId.get(record)
      const counts = one?.kind === 'opened' || Number(time) >= (one?.sinceTime ?? 0)
      return counts ? [record] : []
    }),
  )
}

/** Who points to the records that would go; `changed`: records of the operation, whose links may end with it. */
export async function linkersOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
  changed: ReadonlySet<string>,
): Promise<ReadonlyMap<string, Linkers>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<{ to: string; from: string; link: string | null }>`
    select l.to_id as "to", l.from_id as "from", l.id as link from record_link l
     where l.to_id = any (${ids}::uuid[]) and ${both(inProject('l', at), isLive('l'))}
    union all
    select r.parent_id, r.id, null from record r
     where r.parent_id = any (${ids}::uuid[]) and ${both(inProject('r', at), isLive('r'))}`.execute(
    tx,
  )
  const going = new Set(ids)
  return new Map(
    [...Map.groupBy(rows, ({ to }) => to)].map(([id, all]) => {
      const outside = all.filter(({ from }) => !going.has(from))
      const ending = outside.flatMap(({ from, link }) =>
        link !== null && changed.has(from) ? [{ from, link }] : [],
      )
      return [
        id,
        {
          others: ending.length < outside.length,
          among: [...new Set(all.map(({ from }) => from).filter((from) => going.has(from)))],
          ending,
        },
      ]
    }),
  )
}

/**
 * Of the links and rows the operation put on a record, the values beside them that were changed since, each as it was
 * before the first of these changes: that is what the operation left.
 */
export async function laterParts(
  tx: ScopedDb,
  { at }: RecordWriter,
  { operationId, records }: Asked,
): Promise<LaterParts> {
  const changed = records.filter(({ kind }) => kind === 'changed')
  const { links, rows: cells } = membersIn(changed)
  if (links.length + cells.length === 0) return new Map()
  const put = new Map(
    changed.flatMap(({ changes }) =>
      changes.flatMap(({ place, old, seq }): (readonly [string, number])[] => {
        if (old !== null) return []
        return place.at === 'link'
          ? [[place.linkId, seq]]
          : place.at === 'row'
            ? [[place.rowId, seq]]
            : []
      }),
    ),
  )
  if (put.size === 0) return new Map()
  const { rows } = await sql<{ member: string; path: string; old: JsonValue | null; seq: string }>`
    select coalesce(c.link_id::text, c.item) as member, c.path, c.old_value as old, c.seq::text as seq
      from record_change c
     where c.record_id = any (${idsOf(changed)}::uuid[]) and ${inProject('c', at)}
       and c.operation_id <> ${operationId}::uuid and c.seq > ${Math.min(...put.values())}::int8
       and c.path like '%.%' and (c.link_id = any (${links}::uuid[]) or c.item = any (${cells}::text[]))
     order by c.seq`.execute(tx)
  const later = new Map<string, Map<string, JsonValue | null>>()
  for (const { member, path, old, seq } of rows) {
    if (Number(seq) <= (put.get(member) ?? Infinity)) continue
    const parts = later.get(member) ?? new Map<string, JsonValue | null>()
    later.set(member, parts)
    const part = path.split('.')[1] ?? ''
    if (!parts.has(part)) parts.set(part, old)
  }
  return later
}
