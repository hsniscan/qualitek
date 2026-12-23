import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { ListedRecord, RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { GridRow, RowSource } from '../grid/types.ts'
import { askPatiently } from './patience.ts'

/** Answers that say the definition on screen is not the one the server has for this person now. */
const OUTDATED: ReadonlySet<ErrorCode> = new Set([
  'unknown_field',
  'not_sortable',
  'not_found',
  'forbidden',
])

export interface TableSourceOptions {
  readonly records: RecordsClient
  readonly projectId: string
  readonly view: TableView
  /** Whether the table is still on screen. */
  readonly isOpen: () => boolean
  /** The rows of a page came, read with the rights the table was drawn with. */
  readonly onRows: () => void
  /** The rights or the definition have changed: nothing that was read may stay (decision 0021, section 3). */
  readonly onOutdated: () => void
}

const rowOf = ({ id, version, key, values, closed }: ListedRecord): GridRow => ({
  ...{ id, version, values, closed },
  key: key ?? '',
})

/** For what must not reach the screen any more, not even as a failure: the table is being taken away. */
const never = <T>(): Promise<T> => new Promise(() => undefined)

/** The rows of a table and their number, from the server. */
export function tableSource(options: TableSourceOptions): RowSource {
  const { records, projectId, view, isOpen, onRows, onOutdated } = options
  const { id, recordType, stamp } = view
  const columns = view.columns.map(({ path }) => path)
  const sort = view.sort.map(({ path, desc = false }) => ({ field: path, desc }))

  async function answerOf<T extends { readonly stamp: string }>(
    ask: () => Promise<ApiResult<T>>,
  ): Promise<ApiResult<T>> {
    const result = await askPatiently(ask, isOpen)
    if (result === null) return never()
    if (result.ok ? result.data.stamp === stamp : !OUTDATED.has(result.error.code)) return result
    onOutdated()
    return never()
  }

  return {
    rows: async ({ offset, limit }) => {
      const asked = { view: id, columns, sort, offset, limit }
      const result = await answerOf(() => records.records(projectId, recordType, asked))
      if (!result.ok) return result.error.code === 'service_busy' ? 'busy' : null
      onRows()
      return { rows: result.data.rows.map(rowOf), hasMore: result.data.hasMore }
    },
    count: async () => {
      const result = await answerOf(() => records.recordCount(projectId, recordType, { view: id }))
      return result.ok ? result.data.count : null
    },
  }
}
