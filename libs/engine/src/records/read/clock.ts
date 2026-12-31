/** Which day it is at the project (decision 0019 §1). */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import type { RecordReader } from './load.ts'

/** The time at the project; null: the server or the database does not know its zone, and would not say which day it is. */
export async function clockOf(
  tx: ScopedDb,
  { at }: Pick<RecordReader, 'at'>,
): Promise<Clock | null> {
  const { rows } = await sql<{ timezone: string; known: boolean }>`
    select p.timezone, pg_input_is_valid('2000-01-01 00:00:00 ' || p.timezone, 'timestamptz') as known
      from project p where p.id = ${at.projectId}::uuid`.execute(tx)
  const [project] = rows
  if (project?.known !== true) return null
  try {
    return clockAt(new Date(), project.timezone)
  } catch (error) {
    // the caller says so in its answer and in the log
    if (error instanceof RangeError) return null
    throw error
  }
}
