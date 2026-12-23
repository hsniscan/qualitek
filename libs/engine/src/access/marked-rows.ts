/**
 * Records by their ids, each with its marks (decision 0019 §7, "İşaret yanlış kullanılamaz"). The statement, the column
 * of the marks and the filter that reads it stand together here: a caller names no such column and can read none with
 * the filter of another grant or for another row.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant, ReferenceGrant, SeeAction } from './grant.ts'
import { binFilter, rowFilter } from './row-filter.ts'
import type { RowMarks } from './row-marks.ts'
import { rowRights } from './row-rights.ts'
import type { RowCan } from './row-rights.ts'
import { rowViews } from './row-view.ts'
import { both, inProject, isLive } from './sql-parts.ts'
import type { Fragment, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'

/** The name of the column; what a caller asks for under the same name would be overwritten by it. */
const MARKS = '_marks'
const RIGHTS = '_rights'

export interface MarkedRow<T, M> {
  readonly row: T
  readonly marks: M
}

/** The records a list is about: those that are there, or with `bin` the deleted ones. */
export interface RowsAsked {
  readonly ids: readonly string[]
  readonly columns: Fragment
  readonly bin?: RecordGrant<'delete'> | undefined
}

export interface MarkedRecordRow<T, M> extends MarkedRow<T, M> {
  /** What the person may do with the row; null in the bin, where whoever sees a record may bring it back. */
  readonly can: RowCan | null
}

/**
 * Those of the records that the grant covers, in no order. `columns` are of the record `r`. The marks are asked from
 * each row outwards: for the rows of a page that is faster than the whole set of what the person sees. With `access`
 * each row also says what the person may do with it.
 */
export async function markedRows<T extends { readonly id: string }, A extends SeeAction>(
  tx: ScopedDb,
  grant: RecordGrant<A>,
  { ids, columns, bin }: RowsAsked,
  at: InProject,
  access?: Access,
): Promise<readonly MarkedRecordRow<T, RowMarks<A>>[]> {
  const filter = bin === undefined ? rowFilter(grant, at) : binFilter(bin, grant, at)
  // the marks say who may see the row, but not who may delete it
  const isAsked = bin === undefined ? filter.exists('r') : filter.covers('r')
  const read = access?.record(grant.type, 'read')
  // the checks of a write read the marks of the grant to read and of no other
  const rights =
    access === undefined || bin !== undefined || (read as unknown) !== grant
      ? null
      : rowRights(access, grant.type, at)
  const { rows } = await sql<T & { readonly [MARKS]: unknown; readonly [RIGHTS]: unknown }>`
    select ${columns}, ${filter.marks('r')} as ${sql.id(MARKS)},
           ${rights?.column('r') ?? sql`null`} as ${sql.id(RIGHTS)} from record r
     where r.id = any (${ids}::uuid[]) and ${isAsked}`.execute(tx)
  const viewOf = rowViews(grant)
  return rows.flatMap((row) => {
    const marks = filter.marksOf(row[MARKS], row.id)
    if (viewOf(marks) === null) return []
    const can =
      rights?.canOf(rights.targetsOf(row[RIGHTS], marks as RowMarks as RowMarks<'read'>, row.id)) ??
      null
    return [{ row, marks, can }]
  })
}

/** So many records at most are read as one is; for more it pays to work a set out for their targets. */
const FEW = 50

/** What every row of a link says of the record it points to. */
export interface TargetRow {
  readonly target_id: string
  readonly target_type: string
}

/**
 * The live links from these records and what they point to, by record, field and place. `columns` are of the link `l`
 * and its target `t`. A target is marked by the grant of its own type; one that is deleted, or of a type the person
 * has no grant for, comes without marks and so is shown to nobody.
 *
 * The marks are asked once for each target, however many of the rows point to it: a page of a list stands on a few
 * records, and whether somebody sees one of them may hang on hundreds of others.
 */
export async function markedTargets<T, A extends SeeAction>(
  tx: ScopedDb,
  grants: ReadonlyMap<string, ReferenceGrant<A>>,
  asked: {
    readonly from: readonly string[]
    readonly fields: readonly string[]
    readonly columns: Fragment
  },
  at: InProject,
): Promise<readonly MarkedRow<T & TargetRow, RowMarks<`reference_${A}`> | null>[]> {
  const filters = new Map([...grants].map(([type, grant]) => [type, rowFilter(grant, at)]))
  const many = asked.from.length > FEW ? 'many' : 'few'
  const cases = [...filters].map(
    ([type, filter]) => sql`when ${type} then ${filter.marks('t', many)}`,
  )
  const marks = cases.length === 0 ? sql`null` : sql`case t.type ${sql.join(cases, sql` `)} end`
  const { rows } = await sql<T & TargetRow & { readonly [MARKS]: unknown }>`
    with l as materialized (
           select l.* from record_link l
            where l.from_id = any (${asked.from}::uuid[]) and l.field = any (${asked.fields}::text[])
              and ${both(inProject('l', at), isLive('l'))}),
         t as materialized (
           select t.*, ${marks} as ${sql.id(MARKS)} from record t
            where t.id = any (array(select l.to_id from l)) and ${inProject('t', at)})
    select ${asked.columns}, t.id as target_id, t.type as target_type, ${sql.ref(`t.${MARKS}`)}
      from l join t on t.id = l.to_id
     order by l.from_id, l.field, l.position, l.id`.execute(tx)
  return rows.map((row) => {
    const filter = filters.get(row.target_type)
    return { row, marks: filter?.marksOf(row[MARKS], row.target_id) ?? null }
  })
}
