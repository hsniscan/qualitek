/**
 * The records a write names, as its checks need them (decision 0019 §4 step 5): whether the person sees the record, there
 * or in the bin, and whose it is. Read after the records are locked, in a statement of its own: one that waited for a
 * lock still sees the time before it (assignments.ts).
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { recordParties } from './assignments.ts'
import { anyFilter, binFilter, rowFilter } from './row-filter.ts'
import { rowRights } from './row-rights.ts'
import type { RowTargets } from './row-rights.ts'
import { rowViews } from './row-view.ts'
import type { RowView } from './row-view.ts'
import { both, inProject, ofType } from './sql-parts.ts'
import type { Fragment, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'
import type { WriteTarget } from './write.ts'

export interface NamedRow<T> {
  readonly row: T
  /** Deleted, and the person may see that it is: it can be brought back. */
  readonly inBin: boolean
  readonly view: RowView
  readonly targets: RowTargets
}

interface Asked {
  readonly ids: readonly string[]
  /** Of the record `r`; no name that begins with '_'. */
  readonly columns: Fragment
}

/** Those of the records of the type that the person sees, in no order; the others are not told from none. */
export async function namedRows<T extends { readonly id: string }>(
  tx: ScopedDb,
  access: Access,
  type: string,
  { ids, columns }: Asked,
  at: InProject,
): Promise<readonly NamedRow<T>[]> {
  const read = access.record(type, 'read')
  if (read === null || ids.length === 0) return []
  const live = rowFilter(read, at)
  const erase = access.record(type, 'delete')
  const bin = erase === null ? null : binFilter(erase, read, at)
  const rights = rowRights(access, type, at)
  const { rows } = await sql<
    T & Readonly<Record<'_live' | '_bin' | '_in_bin' | '_rights', unknown>>
  >`
    select ${columns}, ${live.marks('r')} as _live, ${bin?.marks('r') ?? sql`null`} as _bin,
           ${bin?.covers('r') ?? sql`false`} as _in_bin, ${rights.column('r')} as _rights
      from record r where r.id = any (${ids}::uuid[]) and ${both(inProject('r', at), ofType('r', type))}`.execute(
    tx,
  )
  const viewOf = rowViews(read)
  return rows.flatMap((row): readonly NamedRow<T>[] => {
    const inBin = row._in_bin === true && bin !== null
    const marks = inBin ? bin.marksOf(row._bin, row.id) : live.marksOf(row._live, row.id)
    const view = viewOf(marks)
    if (view === null) return []
    return [{ row, inBin, view, targets: rights.targetsOf(row._rights, marks, row.id) }]
  })
}

export interface UndoRow<T> extends NamedRow<T> {
  /** In the bin; `inBin` says whether the person is told so. */
  readonly deleted: boolean
  /** For checkTakeBack; null: the person opens no record of the type. */
  readonly opening: WriteTarget<'create'> | null
}

/**
 * The records an operation changed, for undoing it (decision 0019 §6): as `namedRows`, but whether the person may do it
 * is asked of a deleted record as well. Whoever is not among the answers is outside of what the person sees.
 */
export async function rowsToUndo<T extends { readonly id: string }>(
  tx: ScopedDb,
  access: Access,
  type: string,
  { ids, columns }: Asked,
  at: InProject,
): Promise<readonly UndoRow<T>[]> {
  const read = access.record(type, 'read')
  if (read === null || ids.length === 0) return []
  const filter = anyFilter(read, at)
  const erase = access.record(type, 'delete')
  const bin = erase === null ? null : binFilter(erase, read, at)
  const rights = rowRights(access, type, at)
  const create = access.record(type, 'create')
  const opened = create === null ? null : recordParties(create, at)
  const { rows } = await sql<
    T & Readonly<Record<'_marks' | '_deleted' | '_in_bin' | '_rights' | '_opened', unknown>>
  >`
    select ${columns}, ${filter.marks('r')} as _marks, r.deleted_at is not null as _deleted,
           ${bin?.covers('r') ?? sql`false`} as _in_bin, ${rights.column('r')} as _rights,
           ${opened?.parties('r') ?? sql`null`} as _opened
      from record r where r.id = any (${ids}::uuid[]) and ${filter.exists('r')}`.execute(tx)
  const viewOf = rowViews(read)
  return rows.flatMap((row): readonly UndoRow<T>[] => {
    const marks = filter.marksOf(row._marks, row.id)
    const view = viewOf(marks)
    if (view === null) return []
    const [deleted, inBin] = [row._deleted === true, row._in_bin === true]
    const targets = rights.targetsOf(row._rights, marks, row.id)
    const parties = opened?.partiesOf(row._opened, row.id)
    const opening = parties === undefined ? null : { marks, parties }
    return [{ row, inBin, deleted, view, targets, opening }]
  })
}
