/**
 * A column that says which filter and which row it is from (decision 0014 §1). A statement gives several of them side by
 * side, for a page of rows: one read for another row, or with another filter, would show or allow more than it should.
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { column } from './sql-parts.ts'
import type { Fragment } from './sql-parts.ts'

/** What stands in the column: the stamp of the filter, the id of the row, and what the filter asked. */
export type Stamped<T> = readonly [stamp: number, id: string, value: T]

export interface StampedColumn<T> {
  readonly write: (alias: string, value: Fragment) => RawBuilder<Stamped<T>>
  /** What was asked of the row `id`, as the database gives its id; anything else throws. */
  readonly read: (value: unknown, id: string) => T
}

/** Never the same twice while the process runs, and nothing else reads the column of a statement it sent. */
let stamps = 0

/** `what` names the column in errors. */
export function stampedColumn<T>(
  what: string,
  isValue: (value: unknown) => value is T,
): StampedColumn<T> {
  stamps += 1
  const stamp = stamps
  return {
    write: (alias, value) =>
      sql<Stamped<T>>`jsonb_build_array(${stamp}::int8, ${column(alias, 'id')}, ${value})`,
    read: (value, id) => {
      const [made, of, asked, ...more] = Array.isArray(value) ? (value as readonly unknown[]) : []
      if (made !== stamp || more.length > 0 || !isValue(asked))
        throw new Error(`row filter: not the ${what} of this filter`)
      if (of !== id) throw new Error(`row filter: not the ${what} of this row`)
      return asked
    },
  }
}
