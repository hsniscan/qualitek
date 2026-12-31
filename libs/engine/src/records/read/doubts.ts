/**
 * What is doubtful of the records a person reads, and which records have something doubtful (decision 0034 §4c): the
 * same rules (model/doubts.ts) asked of rows in memory and in the database. In both a rule counts only where the person
 * sees every field it asks, on that row: else the mark, the filter or its number would tell what is closed to them.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { JsonObject } from '@qualitek/definition'
import type { RecordGrant } from '../../access/grant.ts'
import { queryPath } from '../../access/query.ts'
import { showsField } from '../../access/row-filter.ts'
import type { RowMarks } from '../../access/row-marks.ts'
import { rowViews } from '../../access/row-view.ts'
import { both, column, either } from '../../access/sql-parts.ts'
import type { Condition as SqlCondition } from '../../access/sql-parts.ts'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import { doubtsOf } from '../model/doubts.ts'
import type { Doubted } from '../model/doubts.ts'
import type { Doubt } from '../model/types.ts'
import { clockOf } from './clock.ts'
import { asksDay, conditionSql, onDay } from './condition-sql.ts'
import type { ListFields } from './list-fields.ts'
import type { RecordReader } from './load.ts'

/** Those of the type whose fields the person sees on some record. */
function toldTo(
  { models }: RecordReader,
  { type, permits }: RecordGrant<'read'>,
): readonly Doubt[] {
  const isSeen = (path: string): boolean => permits.some(({ visible }) => visible.has(path))
  return (models.doubts.get(type) ?? []).filter(({ asks }) =>
    asks.every(({ field }) => isSeen(field.path)),
  )
}

type DoubtsOn = (data: JsonObject, marks: RowMarks<'read'>) => readonly Doubted[]

/** What is doubtful of a record that was read, by its marks. The day is asked once, whatever the number of records. */
export async function doubtsIn(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
): Promise<DoubtsOn> {
  const doubts = toldTo(reader, grant)
  if (doubts.length === 0) return () => []
  const known = doubts.some(({ when }) => asksDay(when)) ? await clockOf(tx, reader) : null
  // as with a card: the lists answer that the zone is not known, and one day more or less hangs on it here
  const clock = known ?? clockAt(new Date(), 'UTC')
  const viewOf = rowViews(grant)
  return (data, marks) => {
    const view = viewOf(marks)
    return view === null ? [] : doubtsOf(doubts, { data, shows: view.shows, clock })
  }
}

interface Asker {
  readonly reader: RecordReader
  readonly grant: RecordGrant<'read'>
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
  const parts = asked.map(({ when, asks }) => {
    const isDoubtful = conditionSql(onDay(when, today), {
      timeZone,
      texts: fields.texts,
      doubts: () => () => either([]),
      valuesOf: (path) => {
        const own = fields.own(path)
        return own && fields.stored(own)
      },
    })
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
