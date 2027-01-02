import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ListedRecord, OptionsAsked, PageAsked, RecordsClient } from '../api/records-client.ts'
import type { Proposal, ProposalCounts } from '../api/proposals-schema.ts'
import type { TableView } from '../api/views-client.ts'
import { filterOf, type SortChoice, type TableQuery } from '../grid/filters/query.ts'
import type { AskOptions } from '../grid/filters/types.ts'
import type { AskCell } from '../grid/write/cell-names.ts'
import { markFilter } from '../grid/marks/mark-filters.ts'
import type { GridRow, RowSource, RowWrites } from '../grid/types.ts'
import type { AskDeleted } from '../record-acts/bin-list.ts'
import { binQuery } from '../record-acts/bin-query.ts'
import { createLeftKeeper, type LeftKeeper } from '../texts/left-keeper.ts'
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
  /** What an upload left behind in the tables they come from (session/write-desk.ts). */
  readonly left?: LeftKeeper
}

export interface LeftTurn {
  /** Ended when nobody waits for it any more. */
  readonly signal: AbortSignal
  /** What is known from a moment ago will not do. */
  readonly isAnew: boolean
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
  readonly leftovers: (turn: LeftTurn) => Promise<Leftovers | null>
  /** How much waits for a yes here; null: it could not be read, or nobody is told who changes nothing here. */
  readonly proposals: (signal: AbortSignal) => Promise<ProposalCounts | null>
  /** Which values of these records wait for that; at most 200 records. Null: as above. */
  readonly waiting: (
    records: readonly string[],
    isWanted: () => boolean,
  ) => Promise<readonly Proposal[] | null>
}

const NOTHING_LEFT: Leftovers = { groups: [], more: false, doubtful: 0 }

/**
 * What an upload left behind is told to who can correct something of it: the server says for each column whether this
 * person writes into records that are there, by hand or by a file.
 */
const canCorrect = ({ columns, imports }: TableView): boolean =>
  [...columns, ...(imports?.others ?? [])].some(({ write, load }) =>
    [write, load].some((one) => one !== undefined && one.only !== 'create'),
  )

const rowOf = (record: ListedRecord): GridRow => {
  const { id, version, key, values, closed, texts, doubts, approved, can, oldKey } = record
  return {
    ...{ id, version, values, closed },
    key: key ?? '',
    ...(can === undefined ? {} : { can }),
    ...(oldKey === undefined ? {} : { oldKey }),
    ...(texts === undefined ? {} : { texts }),
    ...(doubts === undefined ? {} : { doubts }),
    ...(approved === undefined ? {} : { approved }),
  }
}

const bothOf = (one: object | undefined, other: object | undefined): object | undefined =>
  one === undefined || other === undefined ? (one ?? other) : { all: [one, other] }

/** Which records a table shows, and in which order, as the server is asked. */
export function questionOf(
  view: Pick<TableView, 'id' | 'sort'>,
  query: TableQuery,
  fields: Parameters<typeof filterOf>[0],
): Pick<PageAsked, 'saved' | 'search' | 'filter'> & Required<Pick<PageAsked, 'view' | 'sort'>> {
  const marked = markFilter(query.saved)
  const filter = bothOf(filterOf(fields, query), marked)
  return {
    view: view.id,
    ...(query.saved === null || marked !== undefined ? {} : { saved: query.saved }),
    ...(query.search === '' ? {} : { search: query.search }),
    ...(filter === undefined ? {} : { filter }),
    sort: orderOf(view.sort, query.sort).map(({ path, desc = false }) => ({ field: path, desc })),
  }
}

const untilLater = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** For what must not reach the screen any more, not even as a failure: the table is being taken away. */
const never = <T>(): Promise<T> => new Promise(() => undefined)

/** Reads what a table shows from the server. */
export function tableReader(options: TableReaderOptions): TableReader {
  const { records, projectId, view, isOpen, onRows, onOutdated, writes } = options
  const { id, recordType, stamp } = view
  const columns = view.columns.map(({ path }) => path)
  const fields = filterFields(view)
  const { others = createLane(1), left = createLeftKeeper() } = options
  const lists = createLane(LISTS)
  let newest: symbol | null = null
  let newestOptions: symbol | null = null
  let onAnswered = (): void => undefined
  const hasAnswered = new Promise<void>((resolve) => {
    onAnswered = resolve
  })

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
    const { sort, ...asked } = questionOf(view, query, fields)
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
        onAnswered()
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
  /** Until the table has read its own rows and number, and nobody has asked for anything else. */
  const untilQuiet = async (): Promise<void> => {
    await hasAnswered
    do {
      await Promise.all([lists.quiet(), others.quiet()])
      // what follows an answer is asked only after it
      await untilLater()
    } while (!lists.isQuiet() || !others.isQuiet())
  }
  const extras = createLane(1)
  /**
   * After everything the table asks for itself, one after the other, and in the place of a list: the place of the others
   * is that of a cell somebody has opened, and a third place there is not.
   */
  const last = async <T extends { readonly stamp: string }>(
    ask: () => Promise<ApiResult<T>>,
    isWanted: () => boolean,
  ): Promise<T | null> => {
    const inTurn = (): Promise<ApiResult<T> | null> =>
      extras.run(
        async () => {
          await untilQuiet()
          return lists.run(ask, { isWanted })
        },
        { isWanted },
      )
    const answer = await askPatiently(inTurn, isWanted)
    return answer?.ok === true && answer.data.stamp === stamp ? answer.data : null
  }
  const proposals = async (signal: AbortSignal): Promise<ProposalCounts | null> => {
    if (!canCorrect(view)) return null
    const isWanted = (): boolean => isOpen() && !signal.aborted
    return last(() => records.proposals.count(projectId, recordType, signal), isWanted)
  }
  const waiting: TableReader['waiting'] = async (recordIds, isStillWanted) => {
    const isWanted = (): boolean => isOpen() && isStillWanted()
    let all: readonly Proposal[] = []
    for (;;) {
      const after = all.at(-1)?.id
      const asked = {
        ...{ recordIds, status: 'open' as const },
        ...(after === undefined ? {} : { after }),
      }
      const page = await last(() => records.proposals.list(projectId, recordType, asked), isWanted)
      if (page === null) return null
      all = [...all, ...page.proposals]
      if (!page.hasMore || page.proposals.length === 0) return all
    }
  }
  /** What the view says cannot be is not asked. */
  const leftovers = async ({ signal, isAnew }: LeftTurn): Promise<Leftovers | null> => {
    const [hasTexts, hasDoubts] = [view.texts === true, view.doubts !== undefined]
    if ((!hasTexts && !hasDoubts) || !canCorrect(view)) return NOTHING_LEFT
    const about = { key: [view.person, projectId, id, stamp].join(' '), writes: records.writes() }
    const known = isAnew ? null : left.of(about)
    if (known !== null) return known
    const isWanted = (): boolean => isOpen() && !signal.aborted
    const found = hasTexts
      ? await last(() => records.texts(projectId, recordType, signal), isWanted)
      : { groups: [], more: false }
    if (found === null || !isWanted()) return null
    const asked = { view: id, filter: { has_doubt: true } }
    const counted = hasDoubts
      ? await last(() => records.recordCount(projectId, recordType, asked, signal), isWanted)
      : { count: 0 }
    // of a table that is only looked through for doubts nothing is known then
    if (counted === null && !hasTexts) return null
    const { groups, more } = found
    const now = { groups, more, doubtful: counted?.count ?? null }
    if (counted !== null) left.keep(about, now)
    return now
  }
  return {
    leftovers,
    proposals,
    waiting,
    source,
    options: optionsOf,
    cellOptions: optionsOf,
    deleted,
  }
}
