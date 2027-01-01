/**
 * In how many records a column is filled in (decision 0031, "6b-2'nin tarifi"). The one question about records that no
 * grant is asked for: it stands here so that every statement on their rows is in one place.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { readOnce } from './read-once.ts'

/** What stands in rows of its own, not in the record, and what the program works out. */
const NOT_COUNTED: ReadonlySet<string> = new Set(['computed', 'rollup', 'table', 'link'])
/** A name in SQL is cut after this many letters (an id has none of two bytes); a field may have one letter more. */
const LONGEST_NAME = 63

export interface CountedField {
  readonly field: string
  /** As the definition writes it. */
  readonly type: string
  /** Gathered from other records, and a file may have written into it (`importable`, decision 0034 §5). */
  readonly isLoaded?: boolean
}

/**
 * How many records of the type that are not in the bin have a value in each of these fields, in their order; null: it is
 * not counted. Asked about the whole project, whatever the person may read: whoever may change the roles is told the name
 * of every column on their page as well, and of what is written in one that is closed to them they learn this number and
 * nothing more. The route that asks (`roles`) is closed to everybody else. No field is asked for twice. The records are
 * read once for all fields: to look into each of them again for every field took two to eight times as long (100,000
 * records, ten fields).
 */
export async function filledCounts(
  tx: ScopedDb,
  projectId: string,
  type: string,
  fields: readonly CountedField[],
): Promise<readonly (number | null)[]> {
  const counted = fields
    .filter((one) => one.isLoaded === true || !NOT_COUNTED.has(one.type))
    .map(({ field }) => field)
  if (counted.length === 0) return fields.map(() => null)
  const isShort = counted.every((field) => field.length <= LONGEST_NAME)
  const values = sql.join(counted.map((field) => sql`${sql.id(field)} jsonb`))
  const unpacked = isShort
    ? sql`cross join lateral jsonb_to_record(r.data) as x(${values})`
    : sql.raw('')
  const numbers = counted.map((field, i) => {
    const value = isShort ? sql`x.${sql.id(field)}` : sql`(r.data -> ${field}::text)`
    const isFilled = sql`(${value} not in ('null'::jsonb, '[]'::jsonb)
      or coalesce(r.data -> '$text' ? ${field}::text, false))`
    return sql`count(*) filter (where ${isFilled})::int as ${sql.id(`n${String(i)}`)}`
  })
  const { rows } = await sql<Record<string, number>>`
    select ${sql.join(numbers)} from record r ${unpacked}
     where r.project_id = ${projectId}::uuid and r.type = ${type}
       and r.deleted_at is null`.execute(tx)
  const found = rows[0] ?? {}
  return fields.map(({ field }) => found[`n${String(counted.indexOf(field))}`] ?? null)
}

/** The same of one field, and of a link too: how many of the records lead somewhere by it. */
export async function filledCount(
  tx: ScopedDb,
  projectId: string,
  type: string,
  one: CountedField,
): Promise<number | null> {
  if (one.type !== 'link') return (await filledCounts(tx, projectId, type, [one]))[0] ?? null
  const query = sql<{ filled: number }>`
    select count(distinct l.from_id)::int as filled
      from record_link l join record r on r.id = l.from_id and r.project_id = l.project_id
     where l.project_id = ${projectId}::uuid and l.field = ${one.field} and l.deleted_at is null
       and r.type = ${type} and r.deleted_at is null`
  // a text may stand in one place of the field and a link in another: records, not places, are counted
  const texts = sql<{ filled: number }>`
    select count(*)::int as filled from record r
     where r.project_id = ${projectId}::uuid and r.type = ${type} and r.deleted_at is null and r.data ? '$text'
       and exists (select from jsonb_object_keys(r.data -> '$text') as t(name)
                    where t.name = ${one.field} or starts_with(t.name, ${`${one.field}[`}))
       and not exists (select from record_link l
                        where l.from_id = r.id and l.project_id = r.project_id and l.field = ${one.field}
                          and l.deleted_at is null)`
  const { rows } = await readOnce(tx, () => query.execute(tx))
  const { rows: beside } = await readOnce(tx, () => texts.execute(tx))
  return (rows[0]?.filled ?? 0) + (beside[0]?.filled ?? 0)
}
