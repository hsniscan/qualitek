/**
 * What is doubtful of the records a person reads, and which records have something doubtful (decision 0034 §4c): the
 * same rules (model/doubts.ts) asked of rows in memory and in the database. In both a rule counts only where the person
 * sees every field it asks, on that row: else the mark, the filter or its number would tell what is closed to them.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import { mayApprove } from '../../access/approve.ts'
import type { RecordGrant, SeeAction } from '../../access/grant.ts'
import { queryPath } from '../../access/query.ts'
import { showsField } from '../../access/row-filter.ts'
import type { RowMarks } from '../../access/row-marks.ts'
import { rowViews } from '../../access/row-view.ts'
import { both, column, either, inProject } from '../../access/sql-parts.ts'
import type { Condition as SqlCondition, InProject } from '../../access/sql-parts.ts'
import { OKS, placeInData, WHEN } from '../model/approvals.ts'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import { judgedOn } from '../model/doubts.ts'
import type { Doubted } from '../model/doubts.ts'
import type { Doubt } from '../model/types.ts'
import { clockOf } from './clock.ts'
import { asksDay, conditionSql, onDay } from './condition-sql.ts'
import type { ListFields } from './list-fields.ts'
import type { RecordReader } from './load.ts'

/** Those of the type whose fields the person sees on some record. */
function toldTo(
  { models }: RecordReader,
  { type, permits }: RecordGrant<SeeAction>,
): readonly Doubt[] {
  const isSeen = (path: string): boolean => permits.some(({ visible }) => visible.has(path))
  return (models.doubts.get(type) ?? []).filter(({ asks }) =>
    asks.every(({ field }) => isSeen(field.path)),
  )
}

/** `mayApprove`: the person may say that the value is right, or take it back; only a hint (access/approve.ts). */
export interface DoubtTold extends Doubted {
  readonly mayApprove?: true
}
export interface DoubtsTold {
  readonly doubts: readonly DoubtTold[]
  /** Those that would be doubtful, had nobody approved them. */
  readonly approved: readonly DoubtTold[]
}
const NONE: DoubtsTold = { doubts: [], approved: [] }

/** `writable`: what the person may write on this record. */
type DoubtsOn<A extends SeeAction> = (
  data: JsonObject,
  marks: RowMarks<A>,
  writable: readonly string[],
) => DoubtsTold

/** What is doubtful of a record that was read, by its marks. The day is asked once, whatever the number of records. */
export async function doubtsIn<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<A>,
): Promise<DoubtsOn<A>> {
  const doubts = toldTo(reader, grant)
  if (doubts.length === 0) return () => NONE
  const known = doubts.some(({ when }) => asksDay(when)) ? await clockOf(tx, reader) : null
  // as with a card: the lists answer that the zone is not known, and one day more or less hangs on it here
  const clock = known ?? clockAt(new Date(), 'UTC')
  const viewOf = rowViews(grant)
  return (data, marks, writable) => {
    const shows = viewOf(marks)?.shows
    if (shows === undefined) return NONE
    const told = judgedOn(doubts, { data, shows, clock }).map(({ doubt, approved }) => {
      const may = mayApprove(reader.access, grant.type, doubt, { shows, writable })
      const { paths, rule } = doubt
      const all = paths.map((path) => ({ path, rule, ...(may ? { mayApprove: may } : {}) }))
      return { approved, all }
    })
    return {
      doubts: told.flatMap(({ approved, all }) => (approved ? [] : all)),
      approved: told.flatMap(({ approved, all }) => (approved ? all : [])),
    }
  }
}

/**
 * `isApproved` (model/approvals.ts), of the values as they are stored. The row of a list has only those it was asked for,
 * so the record is looked up, for the few that are doubtful: a value and no `exists`, which could become a join of all.
 */
function approvedIn({ key, digest, asks }: Doubt, at: InProject): (row: string) => SqlCondition {
  return (row) => {
    const data = column('approved', 'data')
    // one object for each value: one call takes no more than a hundred arguments
    const copy = [
      sql`jsonb_build_object(${WHEN}::text, ${digest}::text)`,
      ...asks.map(
        (one) => sql`jsonb_build_object(${one.path}::text,
          coalesce(${data} #> ${[...placeInData(one)]}::text[], 'null'::jsonb))`,
      ),
    ]
    return sql<boolean>`coalesce((
      select ${data} -> ${OKS}::text -> ${key}::text = (${sql.join(copy, sql` || `)})
        from record approved where approved.id = ${column(row, 'id')} and ${inProject('approved', at)}), false)`
  }
}

interface Asker {
  readonly reader: RecordReader
  readonly grant: RecordGrant<SeeAction>
  readonly fields: ListFields
}

/** The rows with something doubtful in one of the fields; null: in any. */
export function doubtfulRows(
  { reader, grant, fields }: Asker,
  paths: readonly string[] | null,
  { today, timeZone }: Clock,
): (row: string) => SqlCondition {
  const { access, at } = reader
  const asked = toldTo(reader, grant).filter(
    (doubt) => paths === null || doubt.paths.some((path) => paths.includes(path)),
  )
  const parts = asked.map((doubt) => {
    const { when, asks } = doubt
    const holds = conditionSql(onDay(when, today), {
      timeZone,
      texts: fields.texts,
      doubts: () => () => either([]),
      valuesOf: (path) => {
        const own = fields.own(path)
        return own && fields.stored(own)
      },
    })
    const isApproved = approvedIn(doubt, at)
    const isDoubtful = (row: string): SqlCondition =>
      sql<boolean>`(${holds(row)} and not ${isApproved(row)})`
    const closedOnSome = asks.filter(({ path }) => queryPath(access, grant, path) === null)
    const shown = [...new Set(closedOnSome.map(({ field }) => field.path))]
    return (row: string): SqlCondition => {
      if (shown.length === 0) return isDoubtful(row)
      // the row has only its values here; asked last, of the few that are doubtful
      const isShown = shown.map((path) => showsField(grant, path, 's', at))
      return sql<boolean>`(${isDoubtful(row)} and exists (
        select from record s where s.id = ${column(row, 'id')} and ${both(...isShown)}))`
    }
  })
  return (row) => either(parts.map((part) => part(row)))
}
