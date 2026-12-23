/** A new record whose values are settled; its numbers and its key are not there yet. */
import type { JsonValue } from '@qualitek/definition'
import type { SettledWrite } from '../model/settle.ts'
import type { RecordModel } from '../model/types.ts'

export interface NewRow {
  readonly type: string
  /** Made by the client (rule 8), in small letters. */
  readonly id: string
  /** From outside: the values as the request has them. */
  readonly values: unknown
}

export interface SettledRow {
  readonly id: string
  readonly model: RecordModel
  readonly write: SettledWrite
}

export interface NewRecord extends SettledRow {
  /** Automatic numbers by field. */
  readonly numbers: Readonly<Record<string, string>>
  /** record.key: the id where records of the type have none. */
  readonly key: string
}

/** Own properties only: a field may be called `constructor`, which every object has. */
const own = <T>(values: Readonly<Record<string, T>>, field: string): T | null =>
  Object.hasOwn(values, field) ? (values[field] ?? null) : null

export const valueOf = (
  { write, numbers }: Pick<NewRecord, 'write' | 'numbers'>,
  field: string,
): JsonValue | null => own(numbers, field) ?? own(write.data, field)
