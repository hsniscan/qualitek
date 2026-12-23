/** Many rows in one statement: a list for each column. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'

export interface Column<T> {
  readonly name: string
  readonly type: string
  readonly of: (row: T) => unknown
}

export const json = (value: JsonValue | null): string | null =>
  value === null ? null : JSON.stringify(value)

/** `from unnest(...)` with a column for each of these, and `n`, the place of the row in the list. */
export function rowsAs<T>(rows: readonly T[], columns: readonly Column<T>[]): RawBuilder<unknown> {
  const lists = columns.map(({ type, of }) => sql`${rows.map(of)}::${sql.raw(type)}[]`)
  const names = sql.join([...columns.map(({ name }) => sql.id(name)), sql`n`])
  return sql`unnest(${sql.join(lists)}) with ordinality as u (${names})`
}

/** One value for all rows, in which each finds what is its own by its id: `(value::jsonb -> r.id::text)`. */
export const byId = <T extends { readonly id: string }>(
  rows: readonly T[],
  of: (row: T) => JsonObject,
): string => JSON.stringify(Object.fromEntries(rows.map((row) => [row.id, of(row)])))
