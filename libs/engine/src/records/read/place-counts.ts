/**
 * What stands in the places of a link with slots (decision 0031, "6b-5'in tarifi"). As filled-counts.ts, and for the same
 * reason: asked about the whole project by whoever may change the roles, whatever they may read, and nothing but numbers
 * is told.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { textPath } from '../model/change-path.ts'
import { readOnce } from './read-once.ts'

export interface SlotField {
  readonly type: string
  readonly field: string
}

/** In how many records that are not in the bin each of the first `places` places is filled, by its number. */
export async function placeCounts(
  tx: ScopedDb,
  projectId: string,
  { type, field }: SlotField,
  places: number,
): Promise<readonly number[]> {
  const query = sql<{ place: number; filled: number }>`
    select l.position as place, count(distinct l.from_id)::int as filled
      from record_link l join record r on r.id = l.from_id and r.project_id = l.project_id
     where l.project_id = ${projectId}::uuid and l.field = ${field} and l.deleted_at is null
       and r.type = ${type} and r.deleted_at is null
     group by l.position
    union all
    select substr(t.name, length(${`${field}[`}) + 1, length(t.name) - length(${`${field}[]`}))::int, count(*)::int
      from record r cross join lateral jsonb_object_keys(r.data -> '$text') as t(name)
     where r.project_id = ${projectId}::uuid and r.type = ${type} and r.deleted_at is null
       and r.data ? '$text' and starts_with(t.name, ${`${field}[`})
     group by t.name`
  const { rows } = await readOnce(tx, () => query.execute(tx))
  // where a text stands no link does: no record is counted twice
  const filled = new Map<number, number>()
  for (const row of rows) filled.set(row.place, (filled.get(row.place) ?? 0) + row.filled)
  return Array.from({ length: places }, (_, place) => filled.get(place) ?? 0)
}

/**
 * Of these places those something was once written into, a text that did not fit too (decision 0034 §4a), also when it was taken out again or the record is in the bin: the
 * history and the undoing of that operation still know the place by its number, so nobody else may get it. A link of a
 * place is never moved to another (link-plan.ts closes it and opens a new one), so its row says it for good.
 */
export async function placesWritten(
  tx: ScopedDb,
  projectId: string,
  { type, field }: SlotField,
  places: readonly number[],
): Promise<readonly number[]> {
  if (places.length === 0) return []
  const query = sql<{ place: number }>`
    select distinct l.position as place
      from record_link l join record r on r.id = l.from_id and r.project_id = l.project_id
     where l.project_id = ${projectId}::uuid and l.field = ${field}
       and l.position = any(${places}::int[]) and r.type = ${type}
    union
    select c.item::int from record_change c
     where c.project_id = ${projectId}::uuid and c.record_type = ${type} and c.path like '@text.%'
       and c.path = ${textPath(field)}
       and c.item = any(${places.map(String)}::text[])
     order by 1`
  const { rows } = await readOnce(tx, () => query.execute(tx))
  return rows.map(({ place }) => place)
}
