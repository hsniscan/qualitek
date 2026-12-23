import type { ReadRecord, RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { FormDefinition, OtherRow } from '../form/types.ts'
import { askPatiently } from './patience.ts'

// The records of a kind that are there already, for what the window says of them while one is added
// (decision 0023, section 2). Only the fields the rules compare are read. All of them or none: a part
// of the list would leave out some that the new one meets.

const PAGE_ROWS = 200
/** A table of rules is short. One that is not is left alone. */
const MOST_PAGES = 5

export const comparedFields = ({ lookups }: FormDefinition): readonly string[] => [
  ...new Set(lookups.flatMap(({ match }) => match.flatMap((one) => Object.values(one)))),
]

type Shown = Pick<ReadRecord, 'id' | 'key' | 'values' | 'closed'>

/** Null: a field of it is closed on this record, so nothing can be said about it. */
export const otherRow = ({ id, key, values, closed }: Shown): OtherRow | null =>
  closed.length > 0 ? null : { id, key, values: values as OtherRow['values'] }

export const joined = (
  before: readonly OtherRow[],
  more: readonly OtherRow[],
): readonly OtherRow[] => [
  ...new Map([...before, ...more].map((row) => [row.id, row] as const)).values(),
]

/** None also when they could not be read: that others are met is a help and holds nothing up. */
export async function readOthers(
  records: RecordsClient,
  projectId: string,
  { recordType, stamp }: Pick<TableView, 'recordType' | 'stamp'>,
  columns: readonly string[],
  isOpen: () => boolean,
): Promise<readonly OtherRow[]> {
  let rows: readonly OtherRow[] = []
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const asked = { columns, offset: page * PAGE_ROWS, limit: PAGE_ROWS }
    const result = await askPatiently(() => records.records(projectId, recordType, asked), isOpen)
    if (result?.ok !== true || result.data.stamp !== stamp) return []
    rows = joined(
      rows,
      result.data.rows.flatMap((row) => otherRow(row) ?? []),
    )
    if (!result.data.hasMore) return rows
  }
  return []
}
