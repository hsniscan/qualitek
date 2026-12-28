/**
 * The records that point to one record, for its card (decision 0032, part A): link by link the first few, and how many
 * there are up to a limit. A record the person does not see is neither counted nor told, and a link that stands in a
 * field closed to them is not named at all.
 *
 * The condition is asked of each row from the row outwards (showsField): worked out as a set, as a list does it, it
 * took almost two seconds for the welds of a line.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import type { Label } from '../../access/column-names.ts'
import type { RecordGrant } from '../../access/grant.ts'
import type { RowValues } from '../../access/project.ts'
import { showsField } from '../../access/row-filter.ts'
import { ALWAYS, existing, filterColumns, inProject, isLive } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import type { ListOption } from '../../access/view-columns.ts'
import { cardField, listsOf, readerOf, summaryOf } from '../../cards/fields.ts'
import { linkedSets } from '../../cards/linked-sets.ts'
import type { LinkedSet } from '../../cards/linked-sets.ts'
import type { CardField } from '../../cards/types.ts'
import type { RecordReader } from './load.ts'
import { readRecords } from './read-records.ts'

export const LINKED = { first: 5, page: 50, counted: 1000 } as const

export interface LinkedRow {
  readonly id: string
  /** Null: records of the type have no number. */
  readonly key: string | null
  /** Of `columns`. */
  readonly values: RowValues
  /** Fields left out on this record only. */
  readonly closed: readonly string[]
}

/** Records of `type` whose `field` points to the record. */
export interface LinkedGroup {
  readonly type: string
  readonly field: string
  readonly label: Label
  readonly columns: readonly CardField[]
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
  /** How many the person sees; not told again with a further page. */
  readonly count?: number
  /** There are more than were counted. */
  readonly isMore?: true
  readonly records: readonly LinkedRow[]
  readonly hasMore: boolean
}

/** The rest of one group. */
export interface LinkedPage {
  readonly type: string
  readonly field: string
  /** The last record that was given. */
  readonly after: string
}

interface Found {
  readonly id: string
  readonly key: string
}

/**
 * Each record once, however often the field points here (one person may stand in two places), in the order of their
 * numbers: the rows are put in order first and asked one after the other, so that `limit` ends the asking.
 */
function rowsOf(
  { at }: RecordReader,
  { type, field, grant }: LinkedSet,
  target: string,
  limit: number,
  among: Condition = ALWAYS,
): RawBuilder<Found> {
  return sql<Found>`
    select r.id, r.key from (
             select ${filterColumns('o')}, o.key from record o
              where o.id in (select l.from_id from record_link l
                              where l.to_id = ${target}::uuid and l.field = ${field}
                                and ${inProject('l', at)} and ${isLive('l')})
                and ${existing('o', type, at)} and ${among}
              order by o.key, o.id offset 0) r
     where ${showsField(grant, field, 'r', at)}
     order by r.key, r.id limit ${limit}`
}

/** With what is shown of the records; `null` for a type the person does not read, which no set is of. */
async function groupOf(
  tx: ScopedDb,
  reader: RecordReader,
  { type, field, label }: LinkedSet,
  ids: readonly string[],
): Promise<Omit<LinkedGroup, 'hasMore'> | null> {
  const card = readerOf(reader.access, type)
  if (card === null) return null
  const columns = summaryOf(card)
  const paths = columns.map(({ path }) => path)
  const read = await readRecords(tx, reader, card.grant, ids, paths)
  const fields = columns.map((column) => cardField(card, column))
  return {
    ...{ type, field, label, columns: fields },
    lists: listsOf(
      new Map([
        ...(reader.access.compiled.described.get(type)?.lists ?? []),
        ...(reader.access.compiled.cards.get(type)?.lists ?? []),
      ]),
      fields.flatMap(({ list }) => list ?? []),
    ),
    records: read.map(({ id, key, values, closed }) => ({ id, key, values, closed })),
  }
}

/** Those that have a record the person sees. */
async function firstOfAll(
  tx: ScopedDb,
  reader: RecordReader,
  sets: readonly LinkedSet[],
  target: string,
): Promise<readonly LinkedGroup[]> {
  if (sets.length === 0) return []
  const each = sets.map(
    (set, n) => sql`
      select ${n}::int as set, count(*)::int as count,
             (array_agg(s.id order by s.key, s.id))[1:${LINKED.first}] as ids
        from (${rowsOf(reader, set, target, LINKED.counted + 1)}) s`,
  )
  const { rows } = await sql<{ set: number; count: number; ids: readonly string[] | null }>`
    ${sql.join(each, sql` union all `)}`.execute(tx)
  const groups: LinkedGroup[] = []
  for (const [n, set] of sets.entries()) {
    const { count = 0, ids = null } = rows.find((row) => row.set === n) ?? {}
    const group = ids === null ? null : await groupOf(tx, reader, set, ids)
    if (group === null) continue
    groups.push({
      ...group,
      count: Math.min(count, LINKED.counted),
      ...(count > LINKED.counted ? { isMore: true } : {}),
      hasMore: count > LINKED.first,
    })
  }
  return groups
}

/** Null: no such group, or the record it goes on from is not one of it the person sees. The two are one answer. */
async function furtherOf(
  tx: ScopedDb,
  reader: RecordReader,
  target: string,
  { set, after }: { readonly set: LinkedSet | undefined; readonly after: string },
): Promise<readonly LinkedGroup[] | null> {
  if (set === undefined) return null
  const from = await rowsOf(reader, set, target, 1, sql<boolean>`o.id = ${after}::uuid`).execute(tx)
  const [last] = from.rows
  if (last === undefined) return null
  const beyond = sql<boolean>`(o.key, o.id) > (${last.key}, ${last.id}::uuid)`
  const { rows } = await rowsOf(reader, set, target, LINKED.page + 1, beyond).execute(tx)
  const ids = rows.slice(0, LINKED.page).map(({ id }) => id)
  const group = await groupOf(tx, reader, set, ids)
  return group && [{ ...group, hasMore: rows.length > LINKED.page }]
}

/**
 * Null: the person does not see the record itself, which is asked first: whatever points to it would tell that it is
 * there. With `page` only that group.
 */
export async function readLinked(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
  page?: LinkedPage,
): Promise<readonly LinkedGroup[] | 'unknown_page' | null> {
  const [own] = await readRecords(tx, reader, grant, [id], [])
  if (own === undefined) return null
  const sets = linkedSets(reader.access, grant.type)
  if (page === undefined) return firstOfAll(tx, reader, sets, id)
  const set = sets.find(({ type, field }) => type === page.type && field === page.field)
  return (await furtherOf(tx, reader, id, { set, after: page.after })) ?? 'unknown_page'
}
