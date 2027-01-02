/**
 * The rows of a file that is taken out to Excel (decision 0035 §1, §2): a part of the records at a time, by what the
 * person may export of them, each with the number of its last change.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { inProject } from '../../access/sql-parts.ts'
import { areShown } from '../read/list-records.ts'
import type { ListRefused } from '../read/list-records.ts'
import type { RecordReader } from '../read/load.ts'
import { readRecords } from '../read/read-records.ts'
import type { ExportRow, ExportRowsAsked } from './contract.ts'

export interface ReadForExport {
  readonly row: Omit<ExportRow, 'mark' | 'cellKey'>
  /** The `seq` of its last change, for the mark alone: it counts the changes of every project. */
  readonly seq: bigint
}

async function lastChanges(
  tx: ScopedDb,
  { at }: RecordReader,
  ids: readonly string[],
): Promise<ReadonlyMap<string, bigint>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<{ id: string; seq: string }>`
    select a.id, coalesce((select c.seq from record_change c
                            where c.record_id = a.id and ${inProject('c', at)}
                            order by c.seq desc limit 1), 0)::text as seq
      from unnest(${ids}::uuid[]) a (id)`.execute(tx)
  return new Map(rows.map(({ id, seq }) => [id, BigInt(seq)]))
}

/**
 * Those of the records the person may export, in the order of `ids`. The caller reads from one snapshot, as every scope
 * that only reads does: else a change could fall between the values and its number, and count as made before them.
 */
export async function exportRows(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'export'>,
  { ids, columns }: ExportRowsAsked,
): Promise<{ readonly ok: true; readonly rows: readonly ReadForExport[] } | ListRefused> {
  if (!areShown(reader, grant, columns)) return { ok: false, code: 'unknown_field' }
  const records = await readRecords(tx, reader, grant, ids, columns)
  const seqs = await lastChanges(
    tx,
    reader,
    records.map(({ id }) => id),
  )
  return {
    ok: true,
    rows: records.map(({ id, key, values, closed, texts }) => ({
      row: { id, key, values, closed, ...(texts === undefined ? {} : { texts }) },
      seq: seqs.get(id) ?? 0n,
    })),
  }
}
