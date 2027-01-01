import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ListedRecord, OptionsAsked, RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { filterOf, type SortChoice, type TableQuery } from '../grid/filters/query.ts'
import type { AskOptions } from '../grid/filters/types.ts'
import type { AskCell } from '../grid/write/cell-names.ts'
import { markFilter } from '../grid/marks/mark-filters.ts'
import type { GridRow, RowSource, RowWrites } from '../grid/types.ts'
import type { AskDeleted } from '../record-acts/bin-list.ts'
import { binQuery } from '../record-acts/bin-query.ts'
import type { Leftovers } from '../texts/leftovers.ts'
import { filterFields } from './kept-query.ts'
import { askPatiently } from './patience.ts'
import { createLane, type Lane } from './request-lane.ts'

/** Answers that say the definition on screen is not the one the server has for this person now. */
const OUTDATED: ReadonlySet<ErrorCode> = new Set([
  'unknown_field',
  'not_sortable',
  'not_filterable',
  'unknown_filter',
  'not_found',
  'forbidden',
])

/** As many as the server takes. */
const SORT_FIELDS = 3

/**
 * The order somebody chose, and after it that of the table: rows that are equal in the one are in the
 * order of the other, and not of their ids (decision 0021, section 3).
 */
function orderOf(own: TableView['sort'], chosen: SortChoice | null): TableView['sort'] {
  if (chosen === null) return own
  return [chosen, ...own.filter(({ path }) => path !== chosen.path)].slice(0, SORT_FIELDS)
}

/** Lists on their way at the same time: that of the filter before, and that of the one now. */
const LISTS = 2

export interface TableReaderOptions {
  readonly records: RecordsClient
  readonly projectId: string
  readonly view: TableView
  /** Whether the table is still on screen. */
  readonly isOpen: () => boolean
  /** The rows of a page came, read with the rights the table was drawn with. */
  readonly onRows: () => void
  /** The rights or the definition have changed: nothing that was read may stay (decision 0021, section 3). */
  readonly onOutdated: () => void
  readonly writes?: RowWrites
  /** For all but lists: whoever else asks beside the table shares it (session/write-desk.ts). */
  readonly others?: Lane
}

export interface TableReader {
  /** The rows and the number of one question. The one that was asked last is the one on screen. */
  readonly source: (query: TableQuery) => RowSource
  readonly options: AskOptions
  /** What a cell can be set to. */
  readonly cellOptions: AskCell
  /** The records in the bin, those that were deleted last first. */
  readonly deleted: AskDeleted
  /** What an upload left behind; null: it could not be read. The rows say it when the rights are others now. */
  readonly leftovers: () => Promise<Leftovers | null>
}

const rowOf = (record: ListedRecord): GridRow => {
  const { id, version, key, values, closed, texts, doubts, can, oldKey } = record
  return {
    ...{ id, version, values, closed },
    key: key ?? '',
    ...(can === undefined ? {} : { can }),
    ...(oldKey === undefined ? {} : { oldKey }),
    ...(texts === undefined ? {} : { texts }),
    ...(doubts === undefined ? {} : { doubts }),
  }
}

const bothOf = (one: object | undefined, other: object | undefined): object | undefined =>
  one === undefined || other === undefined ? (one ?? other) : { all: [one, other] }

/** For what must not reach the screen any more, not even as a failure: the table is being taken away. */
const never = <T>(): Promise<T> => new Promise(() => undefined)

/** Reads what a table shows from the server. */
export function tableReader(options: TableReaderOptions): TableReader {
  const { records, projectId, view, isOpen, onRows, onOutdated, writes } = options
  const { id, recordType, stamp } = view
  const columns = view.columns.map(({ path }) => path)
  const fields = filterFields(view)
  const { others = createLane(1) } = options
  const lists = createLane(LISTS)
  let newest: symbol | null = null
  let newestOptions: symbol | null = null

  const outdated = <T>(): Promise<T> => {
    onOutdated()
    return never()
  }

  /** `T` as long as it is wanted and was read with the rights the table was drawn with. */
  async function answerOf<T extends { readonly stamp: string }>(
    ask: () => Promise<ApiResult<T> | null>,
    isWanted: () => boolean,
  ): Promise<ApiResult<T>> {
    const result = await askPatiently(ask, isWanted)
    if (result === null) return never()
    if (result.ok ? result.data.stamp === stamp : !OUTDATED.has(result.error.code)) return result
    return outdated()
  }

  function source(query: TableQuery): RowSource {
    const me = Symbol('source')
    // Not when it is made: a list that was made and never shown must not put out the one on screen.
    let isStarted = false
    const start = (): void => {
      if (!isStarted) newest = me
      isStarted = true
    }
    const isWanted = (): boolean => isOpen() && newest === me
    const marked = markFilter(query.saved)
    const filter = bothOf(filterOf(fields, query), marked)
    const asked = {
      view: id,
      ...(query.saved === null || marked !== undefined ? {} : { saved: query.saved }),
      ...(query.search === '' ? {} : { search: query.search }),
      ...(filter === undefined ? {} : { filter }),
    }
    const sort = orderOf(view.sort, query.sort).map(({ path, desc = false }) => ({
      field: path,
      desc,
    }))
    return {
      ...(writes === undefined ? {} : { writes }),
      rows: async ({ offset, limit }) => {
        start()
        const page = { ...asked, columns, sort, offset, limit }
        const result = await answerOf(
          () =>
            lists.run(() => records.records(projectId, recordType, page), {
              ...{ isWanted, first: true },
            }),
          isWanted,
        )
        if (!result.ok) return result.error.code === 'service_busy' ? 'busy' : null
        onRows()
        return { rows: result.data.rows.map(rowOf), hasMore: result.data.hasMore }
      },
      count: async () => {
        start()
        const result = await answerOf(
          () => others.run(() => records.recordCount(projectId, recordType, asked), { isWanted }),
          isWanted,
        )
        return result.ok ? result.data.count : null
      },
    }
  }

  const optionsOf = async (asked: OptionsAsked): ReturnType<AskCell> => {
    const me = Symbol('options')
    // A name that is still missing is asked for beside what is typed: only a list puts out the one before.
    const isList = 'search' in asked
    if (isList) newestOptions = me
    const isWanted = (): boolean => isOpen() && (!isList || newestOptions === me)
    const turn = { isWanted, first: true }
    const result = await answerOf(
      () => others.run(() => records.options(projectId, recordType, asked), turn),
      isWanted,
    )
    if (!result.ok) return null
    const { options: found, hasMore, describe } = result.data
    return { options: found, hasMore, ...(describe === undefined ? {} : { describe }) }
  }

  const deleted: AskDeleted = async (asked) => {
    const page = binQuery(asked)
    const result = await answerOf(
      () =>
        others.run(() => records.records(projectId, recordType, page), {
          ...{ isWanted: isOpen, first: true },
        }),
      isOpen,
    )
    if (!result.ok) return result.error.code === 'service_busy' ? 'busy' : null
    return { rows: result.data.rows.map(rowOf), hasMore: result.data.hasMore }
  }
  /**
   * Beside the lists and after them: the place of the others is that of a cell somebody has opened, and a third place
   * there is not.
   */
  const leftovers = async (): Promise<Leftovers | null> => {
    const turn = { isWanted: isOpen }
    const found = await askPatiently(
      () => lists.run(() => records.texts(projectId, recordType), turn),
      isOpen,
    )
    if (found?.ok !== true || found.data.stamp !== stamp) return null
    const asked = { view: id, filter: { has_doubt: true } }
    const counted = await askPatiently(
      () => lists.run(() => records.recordCount(projectId, recordType, asked), turn),
      isOpen,
    )
    const doubtful = counted?.ok === true ? counted.data.count : null
    const { groups, more } = found.data
    return { groups, more, doubtful }
  }
  return { leftovers, source, options: optionsOf, cellOptions: optionsOf, deleted }
}
