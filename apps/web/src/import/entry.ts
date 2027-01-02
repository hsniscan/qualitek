import type { Label } from '../grid/write/cell-rule.ts'
import type { TableColumn, TableOption } from '../api/views-client.ts'

// Which entry of `imports` a file is uploaded with (decision 0034 §1). The page knows no type by name: null means that
// there is no button.

/**
 * A link of the rows whose records an upload may open (`open` of the entry), with what the program has to know of their
 * type. `from`: the path in a row of the file that says it.
 */
export interface OpenedLink {
  /** Without a place: "keepers", also where its columns are "keepers[0]" and "keepers[1]". */
  readonly path: string
  /** The record type it points to, and what one of its records is called. */
  readonly type: string
  readonly label: Label
  /** Every field of its number, in its order; `from` null: the text of the cell itself. */
  readonly key: readonly { readonly field: string; readonly from: string | null }[]
  /** Other links of it, and whose it is (`isOwner`), that a row says as well and the person may write. */
  readonly values: readonly {
    readonly field: string
    readonly from: string
    readonly label: Label
    readonly isOwner?: true | undefined
  }[]
  /** Texts a new one needs which no row says. */
  readonly asks: readonly { readonly field: string; readonly label: Label }[]
}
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
  /** The program gives a part of `match`: a row needs that number in the file, or the next upload would open it anew. */
  readonly isNumbered: boolean
  /** A link of the number -> the one whose number is written for it where a file has none (stand-in.ts). */
  readonly standIn?: Readonly<Record<string, string>> | undefined
  /** The project was set up before an entry could say what it opens: that is nobody's right, and nothing opens it. */
  readonly isFromBefore?: true | undefined
  /** Left out: nothing is opened besides. */
  readonly open?:
    | {
        /** The day of a row, for the first and last one of what is opened. */
        readonly day: string | null
        readonly links: readonly OpenedLink[]
      }
    | undefined
  /** The same rows are written as records of another type too. */
  readonly then?: ImportThen | undefined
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

const isUsable = ({ submits, match }: ImportEntry): boolean => !submits && match.length > 0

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

/** As the server says it of an entry (`then`): records of another type that the same rows are written as. */
export type ImportThen =
  | { readonly label: Label; readonly isClosed: true }
  | {
      readonly label: Label
      readonly type: string
      readonly entry: ImportEntry
      /** The record of the row is written into it. */
      readonly link: TableColumn
      readonly columns: readonly TableColumn[]
      readonly rights: ImportRights
    }
export interface ThenSetup {
  readonly label: Label
  readonly type: string
  readonly entry: ImportEntry
  readonly link: TableColumn
  readonly columns: readonly TableColumn[]
  /** Whether new ones can be written at all; what is there may be changed all the same. */
  readonly canCreate: boolean
  /** Columns a new one goes without, as the person may not write them. */
  readonly closed: readonly string[]
}

/**
 * The records are somebody's, and the person does not write whose: then the file is not asked for it, and nobody would
 * notice that a row names the number of another company (227). The server says so as well (view-then.ts).
 */
export const isOwnerShut = ({ columns, others = [] }: ImportTable): boolean => {
  const all = [...columns, ...others]
  return all.some(({ type }) => type === 'party') && !all.some(({ write }) => write?.owner === true)
}

/** Undefined: the person uploads none of them. */
export function thenSetup(then: ImportThen | undefined, table: ImportTable): ThenSetup | undefined {
  if (then === undefined || 'isClosed' in then || isOwnerShut(table)) return undefined
  const { label, type, entry, link, columns, rights } = then
  const isClosed = ({ write, type: kind }: TableColumn): boolean =>
    kind !== 'sequence' && (write === undefined || write.only === 'update')
  const closed = columns.filter(isClosed)
  const canCreate = rights.canCreate && !closed.some(({ write }) => write?.required === true)
  return {
    ...{ label, type, entry, link, columns, canCreate },
    closed: closed.map(({ path }) => path),
  }
}
