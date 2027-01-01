/**
 * Texts that were linked on many records at once (bind-texts.ts) and taken back: like another upload that is undone,
 * nobody's work on the record, where nothing of it stands any more (decision 0034 §2, 226).
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { BINDS } from '../write/bind-texts.ts'
import type { RecordWriter } from '../write/writer.ts'

/**
 * Those that wrote on one of these records and are undone by now, each with all that has undone it and brought it back.
 * One that was brought back is left out as a whole, also for a record that was passed over then: it stands, and counts
 * as work. Found from the records, as a project has an operation for every cell somebody wrote; one table in each
 * statement (since.ts). Ask it before the records are locked: what is brought back meanwhile then counts as well.
 */
export async function undoneBinds(
  tx: ScopedDb,
  { at }: RecordWriter,
  records: readonly string[],
): Promise<readonly string[]> {
  if (records.length === 0) return []
  const { rows: wrote } = await sql<{ id: string }>`
    select distinct c.operation_id as id from record_change c
     where c.record_id = any (${records}::uuid[]) and ${inProject('c', at)}`.execute(tx)
  const { rows: binds } = await sql<{ id: string }>`
    select o.id from operation o
     where o.id = any (${wrote.map(({ id }) => id)}::uuid[]) and ${inProject('o', at)}
       and o.kind = 'bulk_edit' and starts_with(o.source_ref, ${BINDS})`.execute(tx)
  // the last one of a chain -> all of it; each is undone once at most, and so is what has undone it
  let chains = new Map<string, readonly string[]>(binds.map(({ id }) => [id, [id]]))
  const undone: string[] = []
  for (let isUndone = false; chains.size > 0; isUndone = !isUndone) {
    const { rows } = await sql<{ id: string; of: string }>`
      select o.id, o.reverts_operation_id as of from operation o
       where o.reverts_operation_id = any (${[...chains.keys()]}::uuid[]) and ${inProject('o', at)}`.execute(
      tx,
    )
    const next = new Map(rows.map(({ id, of }) => [of, id]))
    if (isUndone) undone.push(...[...chains].flatMap(([last, all]) => (next.has(last) ? [] : all)))
    chains = new Map(
      [...chains].flatMap(([last, all]) => {
        const id = next.get(last)
        return id === undefined ? [] : [[id, [...all, id]] as const]
      }),
    )
  }
  return undone
}
