/**
 * The list of a record type and how many records it has (decision 0019 §1). In two steps: the ids alone are filtered,
 * put in order and cut into pages, then the records of the page are read as every other record is (read-records.ts). In
 * one step the whole `data` of every record would go through the sort.
 *
 * Whatever a person does not see says nothing here either: a field that is closed to them, on any record, answers a
 * filter and an order as one that does not exist, a linked record they do not see counts as none, and a person they are
 * not told of is found by nobody's id.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant, SeeAction } from '../../access/grant.ts'
import { isShown } from '../../access/query.ts'
import { binFilter, rowFilter } from '../../access/row-filter.ts'
import { ALWAYS, both, column } from '../../access/sql-parts.ts'
import type { Condition as SqlCondition, Fragment } from '../../access/sql-parts.ts'
import {
  mayAskView,
  offeredFilter,
  offeredTable,
  UNFILTERED,
  UNSORTED,
} from '../../access/view-definition.ts'
import type { Clock } from '../model/clock.ts'
import type { Condition } from '../model/condition.ts'
import { readFilter } from '../model/filter.ts'
import { placesOf } from '../model/texts.ts'
import type { FilterCode, FilterField } from '../model/filter.ts'
import { LIMITS } from '../model/limits.ts'
import { clockOf } from './clock.ts'
import { asksDay, conditionSql, onDay } from './condition-sql.ts'
import { doubtfulRows } from './doubts.ts'
import { listFields } from './list-fields.ts'
import type { ListFields } from './list-fields.ts'
import type { RecordReader } from './load.ts'
import { oldKeysFound } from './old-keys.ts'
import type { OldKey } from './names.ts'
import { readRecords } from './read-records.ts'
import type { ReadRecord } from './read-records.ts'
import { foundByKey, keySearch } from './search-sql.ts'
import type { KeySearch } from './search-sql.ts'

export interface RowsRequest {
  /** As the request has it: whatever it is, it is read here. Null and undefined: every record. */
  readonly filter?: unknown
  /** A part of the number. */
  readonly search?: string | undefined
  /** The table the rows are for: what it always filters by holds for them, whatever else is asked (decision 0021 §3). */
  readonly view?: string | undefined
  /** The id of a ready filter of that table. */
  readonly saved?: string | undefined
}

export interface SortBy {
  readonly field: string
  readonly desc?: boolean | undefined
}

export interface ListRequest extends RowsRequest {
  /** Paths of a view. */
  readonly columns: readonly string[]
  /** Empty: by the number. */
  readonly sort: readonly SortBy[]
  readonly offset: number
  readonly limit: number
}

/** Whose rows: those of `read`; with `bin` the deleted ones among them that the person may also delete. */
export interface ListGrants {
  readonly read: RecordGrant<'read'>
  readonly bin?: RecordGrant<'delete'>
}

export interface ListRefused {
  readonly ok: false
  /**
   * time_zone_unknown: that of the project is one the server or the database does not know. not_found: the person has no
   * table of this record type by the id of `view`. unknown_filter: the table has no ready filter by the id of `saved`,
   * or none for this person, or none yet.
   */
  readonly code: FilterCode | 'not_sortable' | 'time_zone_unknown' | 'not_found' | 'unknown_filter'
  /** Only of a field the person may ask for. */
  readonly path?: string
}

export interface ListedRecord extends ReadRecord {
  /** The earlier number the row was found by, when it is not found by the one it has now. */
  readonly oldKey?: OldKey
}

export interface RecordPage {
  readonly ok: true
  readonly rows: readonly ListedRecord[]
  readonly hasMore: boolean
}
export interface RecordCount {
  readonly ok: true
  readonly count: number
}

/** The same with what is exported: the rows somebody may export, by what they may export of them. */
interface SeeGrants<A extends SeeAction> {
  readonly see: RecordGrant<A>
  readonly bin?: RecordGrant<'delete'> | undefined
}

type RowCondition = (row: string) => SqlCondition

interface Rows {
  readonly ok: true
  /** `r` with what an order may read of it, and the condition on it: what follows `from`. */
  readonly rows: Fragment
  readonly search: KeySearch | null
}

/** What a filter may name. */
export const filterFields =
  (fields: ListFields) =>
  (path: string): FilterField | null => {
    const asked = fields.of(path)
    if (asked === null) return null
    const { field, type, linked, people } = asked
    const isOthers = field.path === 'updated_by' && people.changed === null
    return { field, linked, closed: UNFILTERED.includes(type) || isOthers }
  }

interface Asked {
  readonly grant: RecordGrant<SeeAction>
  readonly asks: RowsRequest
}

async function filterOf(
  tx: ScopedDb,
  reader: RecordReader,
  { grant, asks }: Asked,
  fields: ListFields,
): Promise<{ readonly ok: true; readonly where: RowCondition } | ListRefused> {
  const { filter: raw, view, saved } = asks
  // the menu asks it for whoever reads: a field that is closed counts as empty, and would give other rows in silence
  if (view !== undefined && grant.action === 'export' && !mayAskView(reader.access, grant, view))
    return { ok: false, code: 'unknown_field' }
  const ready =
    saved === undefined
      ? undefined
      : view === undefined
        ? null
        : offeredFilter(reader.access, grant, { view, saved })
  if (ready === null) return { ok: false, code: 'unknown_filter' }
  const model = reader.models.types.get(grant.type)
  const ownPaths = model === undefined ? [] : placesOf(model)
  // read before anything is asked of the database; only a day needs the zone
  const read =
    raw === undefined || raw === null ? null : readFilter(raw, filterFields(fields), '', ownPaths)
  if (read?.ok === false) return read
  // the menu gave the view: every field its condition names is one the person may ask for
  const own = view === undefined ? undefined : reader.models.views.get(view)
  const parts = [own, ready, read?.filter].filter((one) => one !== undefined)
  if (parts.length === 0) return { ok: true, where: () => ALWAYS }
  const filter: Condition = { op: 'all', of: parts }
  const asker = { reader, grant, fields }
  if (!asksDay(filter)) return { ok: true, where: whereOf(filter, asker, null) }
  const clock = await clockOf(tx, reader)
  if (clock === null) return { ok: false, code: 'time_zone_unknown' }
  return { ok: true, where: whereOf(onDay(filter, clock.today), asker, clock) }
}

interface Asker {
  readonly reader: RecordReader
  readonly grant: RecordGrant<SeeAction>
  readonly fields: ListFields
}

/** `clock` null: nothing in the filter asks which day it is. */
function whereOf(filter: Condition, asker: Asker, clock: Clock | null): RowCondition {
  const { fields } = asker
  return conditionSql(filter, {
    timeZone: clock?.timeZone ?? '',
    doubts: (paths) => {
      if (clock === null) throw new Error('list: a doubt without a day')
      return doubtfulRows(asker, paths, clock)
    },
    texts: fields.texts,
    valuesOf: (path) => {
      const asked = fields.of(path)
      return asked && fields.stored(asked)
    },
  })
}

/** Whether the rows may be asked for as those of the view: it is a table of theirs, and the person has it. */
const isTheirs = (
  { access }: RecordReader,
  { type }: RecordGrant<SeeAction>,
  view?: string,
): boolean => view === undefined || offeredTable(access, view)?.recordType === type

/** The rows a request is about: those the person sees, that pass the filter and have the text in their number. */
async function rowsOf<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  { see, bin }: SeeGrants<A>,
  request: RowsRequest,
  fields: ListFields,
): Promise<Rows | ListRefused> {
  const { models, at } = reader
  const filter = await filterOf(tx, reader, { grant: see, asks: request }, fields)
  if (!filter.ok) return filter
  const { covers } = bin === undefined ? rowFilter(see, at) : binFilter(bin, see, at)
  const search = keySearch(models, see.type, request.search ?? '')
  const hasHistory = models.types.get(see.type)?.keyHistory === true
  const found = (row: string): SqlCondition =>
    search === null ? ALWAYS : foundByKey(row, search, hasHistory, at)
  const asked = (): SqlCondition => both(filter.where('r'), found('r'))
  return { ok: true, search, rows: fields.rows(covers('r'), asked) }
}

/** An empty value is last both ways; the id makes the order one and the same every time. */
function orderBy(
  sort: readonly SortBy[],
  fields: ListFields,
): { readonly ok: true; readonly by: () => Fragment } | ListRefused {
  const parts: (() => Fragment)[] = []
  for (const { field: path, desc } of sort) {
    const asked = fields.of(path)
    if (asked === null) return { ok: false, code: 'unknown_field' }
    if (UNSORTED.includes(asked.type)) return { ok: false, code: 'not_sortable', path }
    const order = fields.ordered(asked)
    // where no record has a value there is nothing to put in order
    if (order === null) continue
    parts.push(() => sql`${order.value('r')} ${desc === true ? sql`desc` : sql`asc`} nulls last`)
  }
  const last = column('r', 'id')
  const all = (): readonly Fragment[] =>
    sort.length === 0 ? [column('r', 'key'), last] : [...parts.map((part) => part()), last]
  return { ok: true, by: () => sql.join(all()) }
}

interface SortedRows extends Rows {
  readonly by: () => Fragment
}

/** The rows of a list with their order, once every path in the request is one the person may ask for. */
async function sortedRows<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  grants: SeeGrants<A>,
  request: RowsRequest & Pick<ListRequest, 'columns' | 'sort'>,
): Promise<SortedRows | ListRefused> {
  const { see } = grants
  if (!isTheirs(reader, see, request.view)) return { ok: false, code: 'not_found' }
  if (!areShown(reader, see, request.columns)) return { ok: false, code: 'unknown_field' }
  const fields = listFields(reader, see)
  // before the rows, which have the values the order reads as well
  const order = orderBy(request.sort, fields)
  if (!order.ok) return order
  const rows = await rowsOf(tx, reader, grants, request, fields)
  return rows.ok ? { ...rows, by: order.by } : rows
}

/** Whether all of them may be columns of a list. */
export const areShown = <A extends SeeAction>(
  { access }: RecordReader,
  grant: RecordGrant<A>,
  columns: readonly string[],
): boolean => columns.every((path) => path.length <= LIMITS.path && isShown(access, grant, path))

/** A page of the records the person sees. */
export async function listRecords(
  tx: ScopedDb,
  reader: RecordReader,
  grants: ListGrants,
  request: ListRequest,
): Promise<RecordPage | ListRefused> {
  const { read, bin } = grants
  const { columns, offset, limit } = request
  const rows = await sortedRows(tx, reader, { see: read, bin }, request)
  if (!rows.ok) return rows
  // one more than asked for: whether there are more is known without counting them
  const found = await sql<{ id: string }>`
    select r.id from ${rows.rows}
     order by ${rows.by()} limit ${limit + 1} offset ${offset}`.execute(tx)
  const ids = found.rows.slice(0, limit).map(({ id }) => id)
  const page = await readRecords(tx, reader, read, ids, columns, bin)
  const { search } = rows
  const oldKeys = search && (await oldKeysFound(tx, reader, read, ids, search))
  return {
    ok: true,
    rows: page.map((row) => {
      const oldKey = oldKeys?.get(row.id)
      return oldKey === undefined ? row : { ...row, oldKey }
    }),
    hasMore: found.rows.length > limit,
  }
}

/** How many records the same filter and the same text give. */
export async function countRecords(
  tx: ScopedDb,
  reader: RecordReader,
  grants: ListGrants,
  request: RowsRequest,
): Promise<RecordCount | ListRefused> {
  if (!isTheirs(reader, grants.read, request.view)) return { ok: false, code: 'not_found' }
  const { read: see, bin } = grants
  const rows = await rowsOf(tx, reader, { see, bin }, request, listFields(reader, see))
  return rows.ok ? { ok: true, count: await countOf(tx, rows) } : rows
}

async function countOf(tx: ScopedDb, { rows }: Rows): Promise<number> {
  const { rows: counted } = await sql<{ count: number }>`
    select count(*)::int as count from ${rows}`.execute(tx)
  return counted[0]?.count ?? 0
}

export type ListedIds =
  | { readonly ok: true; readonly ids: readonly string[] }
  | { readonly ok: false; readonly code: 'too_many'; readonly count: number }

/**
 * Every record of the list at once, in its order, as far as the person may export it: taken once, so that what is opened
 * or deleted while their values are read moves no row (decision 0035 §1).
 */
export async function listIds(
  tx: ScopedDb,
  reader: RecordReader,
  see: RecordGrant<'export'>,
  request: RowsRequest & Pick<ListRequest, 'columns' | 'sort'>,
  max: number,
): Promise<ListedIds | ListRefused> {
  const rows = await sortedRows(tx, reader, { see }, request)
  if (!rows.ok) return rows
  const found = await sql<{ id: string }>`
    select r.id from ${rows.rows} order by ${rows.by()} limit ${max + 1}`.execute(tx)
  if (found.rows.length > max)
    return { ok: false, code: 'too_many', count: await countOf(tx, rows) }
  return { ok: true, ids: found.rows.map(({ id }) => id) }
}
