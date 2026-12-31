/** A question that reads two whole tables of a project, asked so that it takes as long as reading them does. */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'

/**
 * Both tables are read once and put together. Of a project whose records have just been written, as the demo project, the
 * database believes that there are hardly any, and would look through all of its records again for every link: six seconds
 * for 3,000 records. Only for this one statement.
 */
export async function readOnce<T>(tx: ScopedDb, work: () => Promise<T>): Promise<T> {
  await sql`select set_config('enable_nestloop', 'off', true)`.execute(tx)
  const found = await work()
  await sql`select set_config('enable_nestloop', 'on', true)`.execute(tx)
  return found
}
