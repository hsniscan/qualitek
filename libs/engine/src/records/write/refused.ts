/** Why a record is not written (decision 0019 §1, "Hata kodları"); the others of the request are, all the same. */
import type { FieldRefusal, Refusal } from '../../access/refusal.ts'
import type { FieldError, Place, WriteRefused } from '../model/errors.ts'

export type RowCode =
  | 'validation_failed'
  | Refusal['code']
  | 'key_taken'
  | 'type_not_ready'
  /** Somebody changed the record since the person has seen it. */
  | 'version_conflict'
  /** To be approved, and not doubtful any more; or the person is told of no such doubt, which is not said. */
  | 'doubt_gone'
  /** It is in the bin; told to whoever sees it there, for anybody else there is none. */
  | 'record_deleted'
  /** To be brought back, and not in the bin. */
  | 'not_deleted'
  /** To be deleted, and another record points to it. */
  | 'record_linked'
  /** To be brought back, and what it needs a link to is deleted itself. */
  | 'target_deleted'
  /** More records hang on its key than may be written at once. */
  | 'too_many_dependents'

interface Reason {
  readonly code: RowCode
  readonly fields?: readonly (FieldError | FieldRefusal)[]
  /** Of a key that is taken: the record that has it, when the person sees that one. */
  readonly takenBy?: string | null
  readonly unseen?: readonly Place[]
}

export class RowRefused {
  readonly id: string
  readonly code: RowCode
  readonly fields: readonly (FieldError | FieldRefusal)[]
  readonly takenBy: string | null
  /** Private, as in WriteRefused: this object may end up in an answer. */
  readonly #unseen: readonly Place[]

  constructor(id: string, { code, fields = [], takenBy = null, unseen = [] }: Reason) {
    this.id = id
    this.code = code
    this.fields = fields
    this.takenBy = takenBy
    this.#unseen = unseen
  }

  /** For the log and never for the answer: fields the person does not see that keep the record from being written. */
  forLog(): readonly Place[] {
    return this.#unseen
  }
}

export const refusedValues = (id: string, refused: WriteRefused): RowRefused =>
  new RowRefused(id, {
    ...{ code: 'validation_failed', fields: refused.errors, unseen: refused.forLog() },
  })
