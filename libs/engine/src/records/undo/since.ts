/**
 * What happened after an operation (decision 0019 §6, "Dokunulmamış", "Değişmiş mi"): whether somebody else has worked
 * on a record that would go, who points to it, and which values beside a link are no longer what the operation wrote.
 * One table in each statement, with a list of ids: joined, the database may read all of a project (chain.ts).
 */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { APPROVALS, readChange, writeChange } from '../model/change-path.ts'
import type { Linkers } from '../write/rules.ts'
import type { RecordWriter } from '../write/writer.ts'
import { placeName } from './changes.ts'
import type { Change, Undone } from './changes.ts'
import { membersIn } from './members.ts'
import type { LaterParts } from './plan-parts.ts'

interface Asked {
  /** The operation, and of an upload what has undone parts of it: their changes are nobody's work. */
  readonly own: readonly string[]
  /**
   * Those of other uploads, and of texts linked at once (import/undone-binds.ts), that are undone as a whole, and what
   * has undone them: nobody's work either, where nothing of it stands any more (decision 0034 §2). The rights count them.
   */
  readonly undone: readonly string[]
  readonly records: readonly Undone[]
}

/**
 * That somebody has said of a value that it is right is no work on the record (decision 0034 §4c): it goes with it, and
 * is counted by nobody who asks what was done since.
 */
export const isWork = (alias: string): RawBuilder<boolean> =>
  sql<boolean>`${sql.ref(`${alias}.path`)} not like ${APPROVALS}`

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

interface PlaceRow {
  readonly record: string
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
  readonly seq: string
}
/** A place of a record, as a row of its history calls it. */
export const rowPlace = ({ record, path, item, linkId }: Omit<PlaceRow, 'seq'>): string =>
  [record, path, item ?? '', linkId ?? ''].join(' ')

/**
 * The places where the operations that are undone have left something else than they found: not everything goes back. By
 * `rowPlace`, each with the last change there. `after`: no change up to this one is asked.
 */
export async function leftByUndone(
  tx: ScopedDb,
  { at }: RecordWriter,
  {
    undone,
    ids,
    after,
  }: {
    readonly undone: readonly string[]
    readonly ids: readonly string[]
    readonly after: number
  },
): Promise<ReadonlyMap<string, { readonly record: string; readonly seq: number }>> {
  if (undone.length === 0 || ids.length === 0) return new Map()
  const { rows } = await sql<PlaceRow>`
    select c.record_id as record, c.path, c.item, c.link_id as "linkId", max(c.seq)::text as seq
      from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)}
       and c.operation_id = any (${undone}::uuid[]) and c.seq > ${after}::int8 and ${isWork('c')}
     group by c.record_id, c.path, c.item, c.link_id
    having (array_agg(c.old_value order by c.seq))[1]
           is distinct from (array_agg(c.new_value order by c.seq desc))[1]`.execute(tx)
  return new Map(
    rows.map((row) => [rowPlace(row), { record: row.record, seq: Number(row.seq) }] as const),
  )
}

export interface ChangedSince {
  /** One of `undone`, and has left nothing in the record, is not counted. */
  readonly byAnybody: ReadonlySet<string>
  /** By somebody else than who undoes, those of `undone` counted as well: this is asked for the rights. */
  readonly byOthers: ReadonlySet<string>
}
const NOBODY: ChangedSince = { byAnybody: new Set(), byOthers: new Set() }

/** Those of the records that were changed since in an operation that is none of `own`; an assignment is a change too. */
export async function changedSince(
  tx: ScopedDb,
  writer: RecordWriter,
  { own, undone, records }: Asked,
): Promise<ChangedSince> {
  const { at, userId } = writer
  if (records.length === 0) return NOBODY
  const since = new Map(records.map((one) => [one.id, one.since]))
  const first = Math.min(...since.values())
  const { rows } = await sql<{ record: string; operation: string; seq: string }>`
    select c.record_id as record, c.operation_id as operation, max(c.seq)::text as seq from record_change c
     where c.record_id = any (${idsOf(records)}::uuid[]) and ${inProject('c', at)}
       and c.operation_id <> all (${own}::uuid[]) and c.seq > ${first}::int8 and ${isWork('c')}
     group by c.record_id, c.operation_id`.execute(tx)
  const later = rows.filter(({ record, seq }) => Number(seq) > (since.get(record) ?? 0))
  if (later.length === 0) return NOBODY
  const operations = [...new Set(later.map(({ operation }) => operation))]
  const { rows: others } = await sql<{ id: string }>`
    select o.id from operation o
     where o.id = any (${operations}::uuid[]) and ${inProject('o', at)} and o.actor_id <> ${userId}::uuid`.execute(
    tx,
  )
  const ofOthers = new Set(others.map(({ id }) => id))
  const isUndone = new Set(undone)
  const working = later.filter(({ operation }) => !isUndone.has(operation))
  const left = await leftByUndone(tx, writer, {
    undone: operations.filter((operation) => isUndone.has(operation)),
    ids: [...new Set(later.map(({ record }) => record))],
    after: first,
  })
  return {
    byAnybody: new Set([...working, ...left.values()].map(({ record }) => record)),
    byOthers: new Set(later.flatMap((row) => (ofOthers.has(row.operation) ? [row.record] : []))),
  }
}

/**
 * Of records an upload changed, the places somebody wrote into since, by the order of the changes and not by the value
 * that stands there: one that was written over and written back is no longer the upload's (decision 0034 §2). `undone`:
 * only by operations of `undone`, and nothing of them is left there.
 */
export async function writtenSince(
  tx: ScopedDb,
  writer: RecordWriter,
  { own, undone, records }: Asked,
): Promise<(record: string, change: Change) => 'changed' | 'undone' | null> {
  const { at } = writer
  const all = records.flatMap(({ changes }) => changes.map(({ seq }) => seq))
  if (all.length === 0) return () => null
  const first = all.reduce((least, seq) => Math.min(least, seq))
  const { rows } = await sql<PlaceRow & { readonly working: string | null }>`
    select c.record_id as record, c.path, c.item, c.link_id as "linkId", max(c.seq)::text as seq,
           max(c.seq) filter (where c.operation_id <> all (${undone}::uuid[]))::text as working
      from record_change c
     where c.record_id = any (${idsOf(records)}::uuid[]) and ${inProject('c', at)}
       and c.operation_id <> all (${own}::uuid[]) and c.seq > ${first}::int8
     group by c.record_id, c.path, c.item, c.link_id`.execute(tx)
  const ofUndone = rows.filter(({ seq, working }) => seq !== working)
  const ids = [...new Set(ofUndone.map(({ record }) => record))]
  const left = await leftByUndone(tx, writer, { undone, ids, after: first })
  const last = new Map(
    rows.flatMap((row) => {
      const place = readChange(row)
      if (place === null) return []
      const work = Math.max(Number(row.working ?? 0), left.get(rowPlace(row))?.seq ?? 0)
      return [[`${row.record} ${placeName(place)}`, { work, any: Number(row.seq) }] as const]
    }),
  )
  return (record, { place, seq }) => {
    const there = last.get(`${record} ${placeName(place)}`)
    if (there === undefined || there.any <= seq) return null
    return there.work > seq ? 'changed' : 'undone'
  }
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
 * before the first of these changes: that is what the operation left. Of an upload that is undone as well: what it put
 * back is the same again.
 */
export async function laterParts(
  tx: ScopedDb,
  { at }: RecordWriter,
  { own, records }: Omit<Asked, 'undone'>,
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
       and c.operation_id <> all (${own}::uuid[]) and c.seq > ${Math.min(...put.values())}::int8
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
