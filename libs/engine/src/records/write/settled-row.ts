/** What a request asks for, record by record, and what it comes to once its values are settled. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { SettledWrite } from '../model/settle.ts'
import type { RecordModel } from '../model/types.ts'
import type { LinkPlan } from './link-plan.ts'
import type { Standing, StandingLink } from './standing.ts'
import type { TablePlan } from './table-plan.ts'

interface Named {
  readonly type: string
  /** Made by the client (rule 8), in small letters. */
  readonly id: string
}

/** `texts`: those that do not fit their fields, by path (decision 0034 §4a). Only an import gives any; `loads`: it is one. */
export interface NewRow extends Named {
  readonly op?: 'create'
  /** From outside: the values as the request has them. */
  readonly values: unknown
  readonly texts?: Readonly<Record<string, string>>
  readonly loads?: boolean
  /** Numbers it brings that the program gives otherwise (WriteRequest.gives). */
  readonly gives?: ReadonlySet<string>
  /** As of a change; there is no record yet that could be asked about, so such a value is only left out. */
  readonly proposes?: boolean
}
/** What is approved the server reads from the record, and never from the request. */
export interface Approval {
  /** As the record says its doubts. */
  readonly rule: string
  readonly path: string
  readonly approved: boolean
}
export interface ChangedRow extends Named {
  readonly op: 'update'
  /** The one the person has seen: a record that somebody changed since is not written over. */
  readonly version: number
  /** From outside, as `values`. */
  readonly changes: unknown
  readonly texts?: Readonly<Record<string, string>>
  readonly loads?: boolean
  /** Whoever sends it knows that a value may wait for a yes (decision 0034 §7); else the record is refused for it. */
  readonly proposes?: boolean
  /** Of `changes` the places the person deleted in a file (decision 0035 §6): a pending value there goes for it. */
  readonly clears?: readonly string[]
  /** That a doubtful value is right, or no longer (decision 0034 §4c): only its own route gives it, with no changes. */
  readonly approves?: Approval
}
export interface DeletedRow extends Named {
  readonly op: 'delete'
  readonly version: number
}
/** Brought back from the bin. */
export interface RestoredRow extends Named {
  readonly op: 'restore'
}
export type RequestRow = NewRow | ChangedRow | DeletedRow | RestoredRow

/** A new record; its numbers and its key are not there yet. */
export interface SettledRow {
  readonly op: 'create'
  readonly id: string
  readonly model: RecordModel
  readonly write: SettledWrite
}

export interface NewRecord extends SettledRow {
  /** Automatic numbers by field; one that an upload brought stands in `write` like any other value. */
  readonly numbers: Readonly<Record<string, string>>
  /** record.key: the id where records of the type have none. */
  readonly key: string
}

export interface UpdatedRow {
  readonly op: 'update'
  readonly id: string
  readonly model: RecordModel
  readonly now: Standing
  /** `data` as it will be, for the key. */
  readonly after: JsonObject
  readonly write: SettledWrite
  readonly links: LinkPlan
  readonly rows: TablePlan
  readonly sees: (path: string) => boolean
}

export interface ErasedRow {
  readonly op: 'delete'
  readonly id: string
  readonly model: RecordModel
  readonly now: Standing
}

export interface RevivedRow {
  readonly op: 'restore'
  readonly id: string
  readonly model: RecordModel
  readonly now: Standing
  /** Links that ended with the record and come back with it. */
  readonly links: readonly StandingLink[]
  /** Fields a link of which does not come back: what it points to was deleted since. */
  readonly lost: readonly string[]
  readonly sees: (path: string) => boolean
}

export type AcceptedRow = SettledRow | UpdatedRow | ErasedRow | RevivedRow

/** Own properties only: a field may be called `constructor`, which every object has. */
export const ownValue = <T>(values: Readonly<Record<string, T>>, field: string): T | null =>
  Object.hasOwn(values, field) ? (values[field] ?? null) : null

export const valueOf = (
  { write, numbers }: Pick<NewRecord, 'write' | 'numbers'>,
  field: string,
): JsonValue | null => ownValue(numbers, field) ?? ownValue(write.data, field)

/** Whether the row changes anything; one that does not is not written (decision 0019 §1). */
export const changesNothing = ({ write, links, rows }: UpdatedRow): boolean =>
  Object.keys(write.data).length === 0 && links.changesNothing && rows.changesNothing

/** The only link of each field that has at most one, as the write leaves it; null: none. */
export function singleLink(row: AcceptedRow, field: string): string | null {
  if (row.op === 'create') {
    const change = row.write.links.get(field)
    return change?.form === 'one' ? (change.to?.target ?? null) : null
  }
  const links: readonly { readonly field: string; readonly target: string }[] =
    row.op === 'update' ? row.links.after : row.op === 'restore' ? row.links : []
  return links.find((link) => link.field === field)?.target ?? null
}
