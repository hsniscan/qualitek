/**
 * The uploads of one file that was taken out of a table (decision 0035 §5, 252): it may come back many times, and what
 * it has written itself is no change by somebody else. Whoever uploaded it; a file says of itself which one it is, and
 * that gives no right: it only says which changes are told in which words.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'

export interface FileUploads {
  /** Operation -> that of its upload, which is itself or what it undid a part of. */
  readonly of: ReadonlyMap<string, string>
  /** Operations of uploads that are undone as a whole: nothing of them counts. */
  readonly undone: ReadonlySet<string>
  /** Operations of the others. */
  readonly standing: readonly string[]
  /** The uploads themselves that are not undone: also those that only asked for values, which have no operation. */
  readonly runs: ReadonlySet<string>
}
interface Asked {
  readonly type: string
  /** Of an upload that goes on after a break. */
  readonly operation: string | null
  readonly source: string | null
}

export async function uploadsOf(
  tx: ScopedDb,
  at: InProject,
  { type, operation, source }: Asked,
): Promise<FileUploads> {
  const all = new Map<string, boolean>(operation === null ? [] : [[operation, false]])
  const runs = new Set<string>()
  if (source !== null) {
    const { rows } = await sql<{ run: string; id: string | null; isUndone: boolean }>`
      select i.id as run, i.operation_id as id, i.status = 'undone' as "isUndone" from import_run i
       where ${inProject('i', at)} and i.file_source = ${source} and i.record_type = ${type}`.execute(
      tx,
    )
    for (const { run, id, isUndone } of rows) {
      if (id !== null) all.set(id, isUndone)
      if (!isUndone) runs.add(run)
    }
  }
  const ids = [...all.keys()]
  const { rows: reverts } =
    ids.length === 0
      ? { rows: [] }
      : await sql<{ id: string; of: string }>`
          select o.id, o.reverts_operation_id as of from operation o
           where o.reverts_operation_id = any (${ids}::uuid[]) and ${inProject('o', at)}`.execute(
          tx,
        )
  return {
    of: new Map([
      ...ids.map((id) => [id, id] as const),
      ...reverts.map(({ id, of }) => [id, of] as const),
    ]),
    undone: new Set(ids.filter((id) => all.get(id))),
    standing: ids.filter((id) => all.get(id) === false),
    runs,
  }
}
