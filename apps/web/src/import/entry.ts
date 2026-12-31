import type { Label } from '../grid/write/cell-rule.ts'
import type { TableColumn, TableOption } from '../api/views-client.ts'

// Which entry of `imports` a file is uploaded with (decision 0034 §1). The page knows no type by name: null means that
// there is no button.

/** An entry a view names, as the server says it to this person. */
export interface ImportEntry {
  readonly id: string
  readonly label: Label
  readonly mode: 'insert' | 'update' | 'upsert'
  /** The fields a row finds its record by. */
  readonly match: readonly string[]
  /** Heading -> path: the words the entry knows its columns by. */
  readonly columns: Readonly<Record<string, string>>
  /** It sends the records to a step afterwards. */
  readonly submits: boolean
  /** The program gives a part of `match`: every upload would open each row anew. */
  readonly isNumbered: boolean
}
export interface ImportRights {
  /** `import` together with this one in one permit. */
  readonly canCreate: boolean
  readonly canUpdate: boolean
}

/** What the upload has to know of the table: columns the entry fills and the table does not show stand in `others`. */
export interface ImportTable {
  readonly recordType: string
  readonly columns: readonly TableColumn[]
  readonly others?: readonly TableColumn[] | undefined
  readonly lists: Readonly<Record<string, TableOption[]>>
}

const isUsable = ({ submits, match, isNumbered }: ImportEntry): boolean =>
  !submits && match.length > 0 && !isNumbered

/** `entries` in the order of the view. */
export function usableEntry(
  entries: readonly ImportEntry[],
  { canCreate, canUpdate }: ImportRights,
): ImportEntry | null {
  const first = (mode: ImportEntry['mode']): ImportEntry | undefined =>
    entries.find((entry) => entry.mode === mode && isUsable(entry))
  return (
    (canCreate ? first('upsert') : undefined) ?? (canUpdate ? first('update') : undefined) ?? null
  )
}
